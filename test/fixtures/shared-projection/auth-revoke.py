"""Isolated synthetic PostgreSQL login and revocation linearization regression."""
import ctypes as C
import sys, os, time, threading
from pathlib import Path
root=Path(sys.argv[1])
lib=C.CDLL(str(root/'pkg/usr/lib/x86_64-linux-gnu/libpq.so.5'))
def bind(n,r,a):
    f=getattr(lib,n); f.restype=r; f.argtypes=a; return f
conn=bind('PQconnectdb',C.c_void_p,[C.c_char_p])
status=bind('PQstatus',C.c_int,[C.c_void_p])
execq=bind('PQexec',C.c_void_p,[C.c_void_p,C.c_char_p])
rs=bind('PQresultStatus',C.c_int,[C.c_void_p])
rows=bind('PQntuples',C.c_int,[C.c_void_p])
val=bind('PQgetvalue',C.c_char_p,[C.c_void_p,C.c_int,C.c_int])
field=bind('PQresultErrorField',C.c_char_p,[C.c_void_p,C.c_int])
clear=bind('PQclear',None,[C.c_void_p])
finish=bind('PQfinish',None,[C.c_void_p])
class DBError(Exception): pass
class PG:
    def __init__(self,db,app,user=None):
        opts=f'dbname={db} application_name={app} connect_timeout=3'+(f' user={user}' if user else '')
        self.c=conn(opts.encode())
        if not self.c or status(self.c)!=0:
            if self.c: finish(self.c)
            raise DBError('CONNECT_FAILED')
    def sql(self,s):
        r=execq(self.c,s.encode())
        if not r: raise DBError('NULL_RESULT')
        try:
            if rs(r) not in (1,2): raise DBError((field(r,ord('C')) or b'unknown').decode())
            return [val(r,i,0).decode() for i in range(rows(r))]
        finally: clear(r)
    def close(self): finish(self.c)
A='00000000-0000-4000-8000-000000000001'
B='00000000-0000-4000-8000-000000000002'
H='a'*64
def deny(f,code):
    try: f()
    except DBError as e: assert str(e)==code,(str(e),code)
    else: raise AssertionError('unexpected success')
def await_lock(admin,app):
    deadline=time.monotonic()+5
    while time.monotonic()<deadline:
        if admin.sql(f"SELECT count(*) FROM pg_stat_activity WHERE application_name='{app}' AND wait_event_type='Lock'")==['1']: return
        time.sleep(.025)
    raise AssertionError('lock not observed: '+app)
def start(db,app,user,query):
    result=[]
    def f():
        c=None
        try:
            c=PG(db,app,user);result.append(('ok',c.sql(query)))
        except BaseException as e: result.append(('error',str(e)))
        finally:
            if c:c.close()
    t=threading.Thread(target=f,daemon=True);t.start();return t,result
def join(t,result):
    t.join(8);assert not t.is_alive(),result
    assert len(result)==1,result
    return result[0]
def trial(db,patched):
    admin=PG(db,'qa-admin');hold=PG(db,'qa-holder');alice=PG(db,'qa-alice','qa_projection_a');bob=PG(db,'qa-bob','qa_projection_b')
    try:
        assert alice.sql('select session_user')==['qa_projection_a']
        assert bob.sql('select session_user')==['qa_projection_b']
        assert alice.sql(f"SELECT rc_projection.cursor('{A}')")==['0']
        deny(lambda:bob.sql(f"SELECT rc_projection.cursor('{A}')"),'42501')
        deny(lambda:alice.sql(f"INSERT INTO rc_projection.events VALUES('{A}',1,'{H}')"),'42501')
        # Hold the stream lock so admission is known to have reached a lock wait.
        hold.sql('BEGIN')
        hold.sql(f"SELECT last_seq FROM rc_projection.streams WHERE stream_id='{A}' FOR UPDATE")
        pub,pr=start(db,'qa-publisher','qa_projection_a',f"SELECT rc_projection.ingest('{A}',1,'{H}')")
        await_lock(admin,'qa-publisher')
        if not patched:
            admin.sql(f"DELETE FROM rc_projection.stream_acl WHERE stream_id='{A}' AND principal='qa_projection_a'")
            assert admin.sql(f"SELECT count(*) FROM rc_projection.stream_acl WHERE stream_id='{A}'")==['0']
            hold.sql('COMMIT')
            assert join(pub,pr)==('ok',['INSERTED']),pr
            print('BASELINE_REPRODUCED_INSERT_AFTER_REVOKE_COMMIT',flush=True)
        else:
            revoke,rr=start(db,'qa-revoker',None,f"DELETE FROM rc_projection.stream_acl WHERE stream_id='{A}' AND principal='qa_projection_a'")
            await_lock(admin,'qa-revoker')
            hold.sql('COMMIT')
            assert join(pub,pr)==('ok',['INSERTED']),pr
            assert join(revoke,rr)==('ok',[]),rr
            deny(lambda:alice.sql(f"SELECT rc_projection.ingest('{A}',2,'{H}')"),'42501')
            deny(lambda:alice.sql(f"SELECT rc_projection.cursor('{A}')"),'42501')
            assert admin.sql(f"SELECT last_seq FROM rc_projection.streams WHERE stream_id='{A}'")==['1']
            # Reverse ordering: revoke begins first and holds ACL row until commit.
            admin.sql(f"INSERT INTO rc_projection.stream_acl VALUES('{A}','qa_projection_a')")
            hold.sql('BEGIN')
            hold.sql(f"DELETE FROM rc_projection.stream_acl WHERE stream_id='{A}' AND principal='qa_projection_a'")
            pub,pr=start(db,'qa-revoke-first','qa_projection_a',f"SELECT rc_projection.ingest('{A}',2,'{H}')")
            await_lock(admin,'qa-revoke-first')
            hold.sql('COMMIT')
            assert join(pub,pr)==('error','42501'),pr
            assert admin.sql(f"SELECT last_seq FROM rc_projection.streams WHERE stream_id='{A}'")==['1']
            assert admin.sql(f"SELECT count(*) FROM rc_projection.events WHERE stream_id='{A}'")==['1']
            print('PATCHED_REVOKE_SERIALIZATION_BOTH_ORDERINGS_PASS',flush=True)
        assert bob.sql(f"SELECT rc_projection.cursor('{B}')")==['0']
    finally:
        for c in (hold,alice,bob,admin): c.close()
trial('qa_baseline',False)
trial('qa_candidate',True)
# Deliberately swap the synthetic credential; do not print it.
original=os.environ['PGPASSFILE']; wrong=root/'wrong-pass'
wrong.write_text('*:*:*:qa_projection_b:'+os.environ['QA_WRONG_PASSWORD']+'\n')
wrong.chmod(0o600);os.environ['PGPASSFILE']=str(wrong)
try: deny(lambda:PG('qa_candidate','qa-wrong','qa_projection_b'),'CONNECT_FAILED')
finally: os.environ['PGPASSFILE']=original;wrong.unlink()
print('REAL_SCRAM_LOGIN_AND_WRONG_CREDENTIAL_NEGATIVE_PASS',flush=True)
