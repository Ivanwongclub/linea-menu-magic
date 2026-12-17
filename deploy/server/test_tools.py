import io
import tarfile
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from detect import select_project
from legacy import eligible, fingerprint, purge
from transfer import sha, unpack, receive, NoRedirect


class Tools(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.src = Path(t.name)/'test.tar'
        self.dest = Path(t.name)/'private'
        self.row = dict(id='test',bucket_id='product-models',name='models/test/model.obj',
                        item_code='MO01',version='v1',linked=False,protected=False,is_public=False,
                        digest='fixture')

    def test_many_sites(self):
        names = ['a-frontend-1','b-frontend-1']
        with self.assertRaises(RuntimeError):
            select_project(names,None)
        self.assertEqual(select_project(names,'b'),'b')
        with self.assertRaises(RuntimeError):
            select_project(names,'c')

    def test_untrusted_archives(self):
        for name,kind in [('../unsafe',tarfile.REGTYPE),('display/index.json',tarfile.SYMTYPE),
                          ('originals/file',tarfile.REGTYPE),('metadata.json',tarfile.LNKTYPE)]:
            with tarfile.open(self.src,'w') as tar:
                entry = tarfile.TarInfo(name)
                entry.type,entry.size = kind,1
                tar.addfile(entry,io.BytesIO(b'x'))
            with self.assertRaises(RuntimeError):
                unpack(self.src,sha(self.src),self.dest)
            self.assertFalse(self.dest.exists())
            self.assertFalse((self.dest.parent/'unsafe').exists())

    def test_wrong_digest(self):
        self.src.write_bytes(b'bad')
        with self.assertRaisesRegex(RuntimeError,'checksum'):
            unpack(self.src,'f'*64,self.dest)

    def test_downgrade_refused(self):
        with patch('builtins.input',return_value='e'*64), patch('getpass.getpass',return_value='http://example.invalid'):
            with self.assertRaisesRegex(RuntimeError,'HTTPS'):
                receive(self.dest)
        with self.assertRaises(ValueError):
            NoRedirect().redirect_request()

    def test_protected(self):
        self.assertTrue(eligible(self.row))
        for change in [dict(protected=True),dict(linked=True),dict(is_public=True),
                       dict(bucket_id='artwork-originals'),dict(name='models/test/../secret'),
                       dict(item_code='MO10'),dict(item_code='MO01-new'),dict(version=None)]:
            self.assertFalse(eligible({**self.row,**change}))

    def test_concurrent_reference(self):
        rows=[self.row]
        scan=iter([rows,[dict(self.row,protected=True)]])
        with self.assertRaisesRegex(RuntimeError,'References changed'):
            purge(rows,fingerprint(rows),lambda:next(scan),lambda *_:self.fail('deleted'))

    def test_changed_checksum(self):
        rows=[self.row]
        with self.assertRaisesRegex(RuntimeError,'Plan changed'):
            purge(rows,'invalid',lambda:rows,lambda *_:self.fail('deleted'))

    def test_worker_no_overwrite(self):
        from prepare import provision
        from unittest.mock import Mock
        site = Mock(jwt=self.src.parent/'private-jwt/worker.jwt')
        site.name = "test"
        site.current.return_value = {'worker':None}

        def issue(*args,stdout,check):
            stdout.write(b'x'*180)
            stdout.flush()

        with patch('prepare.subprocess.run',side_effect=issue):
            provision(site)
            with self.assertRaises(RuntimeError):
                provision(site)
        self.assertEqual(site.jwt.parent.stat().st_mode & 0o077,0)

    def test_operator_explicit(self):
        from prepare import operator
        from unittest.mock import Mock
        site = Mock()
        with self.assertRaises(ValueError):
            operator(site,'unknown')
        site.sql.assert_not_called()
        operator(site,'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
        self.assertIn('user_is_catalogue_editor',site.sql.call_args.args[0])

    def test_signed_download(self):
        import contextlib
        import hashlib
        import http.server
        import ssl
        import subprocess
        import threading
        from urllib.request import HTTPSHandler, build_opener
        data = b'private-test-transfer'
        digest = hashlib.sha256(data).hexdigest()
        pem = str(self.src.parent/'test.pem')
        subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-keyout',pem,
                        '-out',pem,'-days','1','-nodes','-subj','/CN=localhost',
                        '-addext','subjectAltName=IP:127.0.0.1'],check=True,stderr=subprocess.DEVNULL)

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self,*args):
                pass

            def do_GET(self):
                if self.path != '/archive?signature=fixture':
                    self.send_error(403)
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(data)

        def verify(source, expected, destination):
            self.assertEqual(expected,sha(source))
            self.assertEqual(destination,self.dest)

        with http.server.HTTPServer(('127.0.0.1',0),Handler) as server:
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(pem)
            server.socket = context.wrap_socket(server.socket,server_side=True)
            t = threading.Thread(target=server.serve_forever,daemon=True)
            t.start()
            try:
                url = 'https://127.0.0.1:%d/archive?signature=fixture' % server.server_port
                trust = HTTPSHandler(context=ssl.create_default_context(cafile=pem))
                with contextlib.ExitStack() as stack:
                    stack.enter_context(patch('transfer.build_opener',lambda redirect:build_opener(redirect,trust)))
                    stack.enter_context(patch('builtins.input',return_value=digest))
                    stack.enter_context(patch('getpass.getpass',return_value=url))
                    called = stack.enter_context(patch('transfer.unpack',side_effect=verify))
                    receive(self.dest)
                    called.assert_called_once()
            finally:
                server.shutdown()
                t.join()
