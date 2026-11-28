-- Review-only schema, installed by a trusted DB administrator in a dedicated database.
-- Application roles must not own this schema, inherit its owner, or have direct table access.
BEGIN;
CREATE SCHEMA rc_projection;
REVOKE ALL ON SCHEMA rc_projection FROM PUBLIC;
CREATE TABLE rc_projection.streams(stream_id uuid PRIMARY KEY,last_seq bigint NOT NULL DEFAULT 0 CHECK(last_seq>=0));
CREATE TABLE rc_projection.stream_acl(stream_id uuid NOT NULL REFERENCES rc_projection.streams, principal name NOT NULL, PRIMARY KEY(stream_id,principal));
CREATE TABLE rc_projection.events(stream_id uuid NOT NULL REFERENCES rc_projection.streams,seq bigint NOT NULL CHECK(seq>0),commitment text NOT NULL CHECK(commitment ~ '^[0-9a-f]{64}$'),PRIMARY KEY(stream_id,seq));
CREATE FUNCTION rc_projection.ingest(p_stream uuid,p_seq bigint,p_commitment text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,rc_projection,pg_temp AS $fn$
DECLARE high bigint; old text;
BEGIN
  -- Serialize revocation with in-flight authorized requests; retain the ACL lock to transaction end.
  PERFORM 1 FROM rc_projection.stream_acl WHERE stream_id=p_stream AND principal=session_user FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECTION_SCOPE_DENIED' USING ERRCODE='42501';
  END IF;
  IF p_seq IS NULL OR p_seq<1 OR p_commitment IS NULL OR p_commitment !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'PROJECTION_INVALID_EVENT' USING ERRCODE='22023';
  END IF;
  SELECT last_seq INTO STRICT high FROM rc_projection.streams WHERE stream_id=p_stream FOR UPDATE;
  IF p_seq<=high THEN
    SELECT commitment INTO old FROM rc_projection.events WHERE stream_id=p_stream AND seq=p_seq;
    IF old IS DISTINCT FROM p_commitment THEN RAISE EXCEPTION 'PROJECTION_EVENT_CONFLICT' USING ERRCODE='23505'; END IF;
    RETURN 'REPLAY';
  END IF;
  IF p_seq<>high+1 THEN RAISE EXCEPTION 'PROJECTION_SEQUENCE_GAP' USING ERRCODE='22023'; END IF;
  INSERT INTO rc_projection.events VALUES(p_stream,p_seq,p_commitment);
  UPDATE rc_projection.streams SET last_seq=p_seq WHERE stream_id=p_stream;
  RETURN 'INSERTED';
END
$fn$;
REVOKE ALL ON FUNCTION rc_projection.ingest(uuid,bigint,text) FROM PUBLIC;
CREATE FUNCTION rc_projection.cursor(p_stream uuid) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,rc_projection,pg_temp AS $fn$
DECLARE high bigint;
BEGIN
  -- Serialize revocation with in-flight authorized requests; retain the ACL lock to transaction end.
  PERFORM 1 FROM rc_projection.stream_acl WHERE stream_id=p_stream AND principal=session_user FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECTION_SCOPE_DENIED' USING ERRCODE='42501';
  END IF;
  SELECT last_seq INTO STRICT high FROM rc_projection.streams WHERE stream_id=p_stream;
  RETURN high;
END
$fn$;
REVOKE ALL ON FUNCTION rc_projection.cursor(uuid) FROM PUBLIC;
CREATE FUNCTION rc_projection.checkpoint(p_stream uuid) RETURNS TABLE(seq bigint,commitment text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,rc_projection,pg_temp AS $fn$
DECLARE high bigint; digest text;
BEGIN
  PERFORM 1 FROM rc_projection.stream_acl WHERE stream_id=p_stream AND principal=session_user FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROJECTION_SCOPE_DENIED' USING ERRCODE='42501'; END IF;
  SELECT s.last_seq,e.commitment INTO STRICT high,digest FROM rc_projection.streams s
    LEFT JOIN rc_projection.events e ON e.stream_id=s.stream_id AND e.seq=s.last_seq
    WHERE s.stream_id=p_stream;
  IF (high=0 AND digest IS NOT NULL) OR (high>0 AND digest IS NULL) THEN
    RAISE EXCEPTION 'PROJECTION_CHECKPOINT_CORRUPT';
  END IF;
  RETURN QUERY SELECT high,digest;
END
$fn$;
REVOKE ALL ON FUNCTION rc_projection.checkpoint(uuid) FROM PUBLIC;
COMMIT;
