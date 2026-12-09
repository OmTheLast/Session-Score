"""Packaged multi-agent regression: uv run --with playwright python desktop/turbella-smoke.py APP."""
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from smoke import METER

class Daemon:
    def __init__(self):
        self.events=[]
        self.available=True
        owner=self
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args): pass
            def do_GET(self):
                if not owner.available:
                    self.send_response(503);self.end_headers();return
                if self.path=='/status':
                    self.send_response(200);self.end_headers();self.wfile.write(b'{"sessions":[]}');return
                self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
                index=0
                try:
                    self.wfile.write(b': hello\n\n');self.wfile.flush()
                    while owner.available:
                        while index<len(owner.events):
                            event=owner.events[index];index+=1
                            self.wfile.write(('data: '+json.dumps(event)+'\n\n').encode());self.wfile.flush()
                        time.sleep(.03)
                except (BrokenPipeError,ConnectionResetError):pass
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        threading.Thread(target=self.server.serve_forever,daemon=True).start()
    def emit(self,session,kind,**kw):
        self.events.append(dict(session=session,kind=kind,ts=int(time.time()*1000),**kw))

with tempfile.TemporaryDirectory(prefix='score-agents-smoke-') as tmp:
    daemon=Daemon();profile=Path(tmp)/'profile'
    binary=Path(sys.argv[1]).resolve()/'Contents/MacOS/Session Score'
    child=subprocess.Popen([str(binary),'--remote-debugging-port=0',f'--user-data-dir={profile}'],
        env={**os.environ,'TURBELLA_PORT':str(daemon.server.server_port)})
    try:
        portfile=profile/'DevToolsActivePort'
        for _ in range(200):
            if child.poll() is not None:raise RuntimeError('App exited')
            if portfile.exists() and portfile.stat().st_size:break
            time.sleep(.1)
        with sync_playwright() as pw:
            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:'+portfile.read_text().splitlines()[0])
            page=browser.contexts[0].pages[0];page.wait_for_url('score://studio/')
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            page.locator('#activity-source').select_option('turbella')
            expect(page.get_by_text('Link all agents',exact=True)).to_be_visible()
            expect(page.locator('#activity-source')).to_have_value('turbella')
            page.get_by_role('slider',name='Reverb',exact=True).fill('22')
            page.reload();expect(page.get_by_role('slider',name='Reverb',exact=True)).to_have_value('22')
            page.get_by_text('Link all agents',exact=True).click()
            state=page.locator('#link-state');expect(state).to_contain_text('idle')
            assert not page.evaluate(METER)
            daemon.emit('claude','turn',agent='claude');expect(state).to_contain_text('1 agent session working')
            daemon.emit('claude','tool',status='waiting',tool='Read',prompt='PRIVATE_FIXTURE')
            expect(page.locator('#activity')).to_contain_text('Read a file')
            daemon.emit('cursor','turn',agent='cursor');expect(state).to_contain_text('2 agent sessions working')
            daemon.emit('cursor','tool',status='waiting',tool='Edit')
            expect(page.locator('#activity')).to_contain_text('Edit code')
            page.wait_for_function(METER)
            daemon.emit('claude','stop');expect(state).to_contain_text('1 agent session working')
            daemon.available=False
            expect(state).to_contain_text('disconnected')
            page.wait_for_function(f'()=>!({METER})()')
            daemon.available=True
            expect(state).to_contain_text('idle',timeout=8000)
            assert not page.evaluate(METER), 'old backlog restarted audio'
            daemon.emit('fresh','turn',agent='claude');expect(state).to_contain_text('1 agent session working')
            daemon.emit('fresh','tool',status='waiting',tool='Edit');page.wait_for_function(METER)
            daemon.emit('fresh','stop',status='error');page.wait_for_function(f'()=>!({METER})()')
            assert 'PRIVATE_FIXTURE' not in page.locator('body').inner_text()
            page.locator('#effects-enabled').uncheck()
            expect(page.get_by_role('slider',name='Reverb',exact=True)).to_be_disabled()
            page.locator('#activity-source').select_option('codex')
            expect(page.get_by_text('Link all Codex',exact=True)).to_be_visible()
            assert not errors,errors
            print('PASS: packaged source selection, saved effects, Claude/Cursor actions, overlap, source loss, stale replay rejection, fresh reconnect, cancellation, privacy and source switching.')
    finally:
        daemon.available=False;daemon.server.shutdown();daemon.server.server_close()
        child.terminate();child.wait(timeout=10)
