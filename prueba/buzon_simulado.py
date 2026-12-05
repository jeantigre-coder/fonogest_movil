"""Buzón simulado: sirve fonogest_movil y simula la API de Supabase (inicio de sesión + tabla inbox) en el mismo origen.
Solo para pruebas en la computadora, sin cuenta de Supabase. Uso, desde fonogest_movil/:
    py -3 prueba/buzon_simulado.py . buzon_prueba.json 8767
Luego abre http://127.0.0.1:8767/prueba/simulado.html (configura la app contra este buzón) — correo cualquiera, contraseña «clave-prueba».
Lo recibido queda en buzon_prueba.json (solo sobres cifrados)."""
import json, sys, http.server, functools, pathlib
RAIZ, SALIDA, PUERTO = sys.argv[1], pathlib.Path(sys.argv[2]), int(sys.argv[3])
filas = {}
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def _json(self, codigo, datos=None):
        cuerpo = json.dumps(datos or {}).encode()
        self.send_response(codigo); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(cuerpo))); self.end_headers(); self.wfile.write(cuerpo)
    def do_POST(self):
        largo = int(self.headers.get('Content-Length', 0)); datos = json.loads(self.rfile.read(largo) or b'{}')
        if self.path.startswith('/auth/v1/token'):
            if self.headers.get('apikey') != 'anon-prueba': return self._json(401, {'msg': 'apikey'})
            if 'grant_type=password' in self.path and datos.get('password') != 'clave-prueba': return self._json(400, {'error_description': 'Invalid login credentials'})
            return self._json(200, {'access_token': 'tok', 'refresh_token': 'ref', 'expires_in': 3600, 'user': {'email': datos.get('email', '')}})
        if self.path.startswith('/rest/v1/inbox'):
            if self.headers.get('Authorization') != 'Bearer tok': return self._json(401, {'message': 'JWT'})
            filas.setdefault(datos['id'], datos); SALIDA.write_text(json.dumps(list(filas.values()), indent=1), encoding='utf-8')
            self.send_response(201); self.send_header('Content-Length', '0'); self.end_headers(); return
        self._json(404)
http.server.ThreadingHTTPServer(('127.0.0.1', PUERTO), functools.partial(H, directory=RAIZ)).serve_forever()
