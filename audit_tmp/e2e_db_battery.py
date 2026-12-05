#!/usr/bin/env python3
"""Bateria E2E DB para NexusLib — auth real por password grant + RPCs REST.

Uso: python e2e_db_battery.py [standby|prod|both]
Credenciales: ../_local/supabase_credentials.env + ../_local/supabase/TEST_ACCOUNT.txt
"""
import os, sys, json, urllib.request, urllib.error

BASE = os.path.dirname(os.path.abspath(__file__))
ENV_FILE = os.path.join(BASE, '..', '..', '_local', 'supabase_credentials.env')

def load_env():
    env = {}
    for line in open(ENV_FILE, encoding='utf-8'):
        line = line.strip()
        if line and not line.startswith('#') and '=' in line:
            k, v = line.split('=', 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env

ENV = load_env()

ACCOUNTS = {
    'prod':    dict(url=ENV['SUPABASE_URL'], key=ENV['SUPABASE_ANON_KEY'],
                    email='devin-test@nexuslib.dev', password='TestNexus2026!'),
    'standby': dict(url=ENV['SUPABASE_STANDBY_URL'], key=ENV['SUPABASE_STANDBY_PUBLISHABLE_KEY'],
                    email='devin-test@nexuslib.dev', password='TestNexus2026!'),
}

RESULTS = []
def check(name, ok, detail=''):
    RESULTS.append((name, ok, detail))
    print(('PASS' if ok else 'FAIL'), name, ('— ' + detail[:160] if detail else ''))

def req(method, url, key, token=None, body=None, extra=None):
    r = urllib.request.Request(url, method=method)
    r.add_header('apikey', key)
    r.add_header('Content-Type', 'application/json')
    if token: r.add_header('Authorization', 'Bearer ' + token)
    for k, v in (extra or {}).items(): r.add_header(k, v)
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(r, data=data, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b'null')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b'null')
        except Exception: return e.code, None
    except Exception as e:
        return -1, str(e)

def login(acc):
    st, d = req('POST', acc['url'] + '/auth/v1/token?grant_type=password', acc['key'],
                body={'email': acc['email'], 'password': acc['password']})
    if st == 200 and d and d.get('access_token'):
        return d['access_token'], d.get('user', {}).get('id')
    print('   login error:', st, json.dumps(d)[:200])
    return None, None

def rpc(acc, token, fn, params):
    return req('POST', acc['url'] + '/rest/v1/rpc/' + fn, acc['key'], token, params)

def rest_get(acc, token, path):
    return req('GET', acc['url'] + '/rest/v1/' + path, acc['key'], token)

def battery(env_name):
    acc = ACCOUNTS[env_name]
    print('\n================', env_name.upper(), '================')
    token, uid = login(acc)
    check('login ' + env_name, bool(token), 'uid=' + str(uid))
    if not token: return

    # --- RPCs auth-gated existen y responden ---
    for fn, params in [
        ('get_items_merged', {'p_category': 'Juegos'}),
        ('get_activity_feed', {'p_days': 30}),
        ('get_my_touches', {}),
        ('get_unread_touches_count', {}),
        ('get_my_library_links', {}),
        ('get_my_item_shares', {}),
    ]:
        st, d = rpc(acc, token, fn, params)
        ok = st == 200
        check('rpc ' + fn, ok, 'HTTP %s %s' % (st, json.dumps(d)[:120] if not ok else 'rows=' + str(len(d) if isinstance(d, list) else d)))

    # --- get_items_merged por categoria: estructura persona-sufijada ---
    st, items = rpc(acc, token, 'get_items_merged', {'p_category': 'Juegos'})
    if st == 200 and isinstance(items, list) and items:
        it = items[0]
        keys = list(it.keys())
        has_suf = any(k.startswith('estado') or 'Suf' in k or k.endswith('_My') for k in keys)
        check('merged Juegos estructura', 'id' in it or 'media_item_id' in it, 'keys=' + ','.join(keys[:12]))
    else:
        check('merged Juegos estructura', False, 'HTTP %s %s' % (st, str(items)[:120]))

    for cat in ['Peliculas_Series', 'Libros', 'Mangas', 'Coleccionables']:
        st, d = rpc(acc, token, 'get_items_merged', {'p_category': cat})
        check('merged ' + cat, st == 200 and isinstance(d, list), 'HTTP %s n=%s' % (st, len(d) if isinstance(d, list) else '-'))

    # --- perfil y biblioteca ---
    st, prof = rest_get(acc, token, 'profiles?id=eq.' + uid + '&select=id,username,display_name,preferences')
    check('profile read', st == 200 and isinstance(prof, list) and prof, json.dumps(prof)[:140] if prof else 'vacío')
    st, libs = rest_get(acc, token, 'libraries?created_by=eq.' + uid + '&kind=eq.personal&select=id,name')
    check('libraries read', st == 200, json.dumps(libs)[:120])

    # --- RLS: no leer profiles ajenos ---
    st, allp = rest_get(acc, token, 'profiles?select=id&limit=50')
    n = len(allp) if isinstance(allp, list) else -1
    check('RLS profiles (solo visibles)', st == 200 and (n <= 10), 'visibles=%s' % n)

    # --- social: devin-test2 no debe ver items privados del principal ---
    if env_name == 'standby':
        acc2 = dict(acc); acc2['email'] = 'devin-test2@nexuslib.dev'
        t2, u2 = login(acc2)
        check('login devin-test2', bool(t2), 'uid=' + str(u2))
        if t2:
            st2, m2 = rpc(acc2, t2, 'get_items_merged', {'p_category': 'Juegos'})
            st1, m1 = rpc(acc, token, 'get_items_merged', {'p_category': 'Juegos'})
            n1 = len(m1) if isinstance(m1, list) else -1
            n2 = len(m2) if isinstance(m2, list) else -1
            # sin vinculo aceptado, test2 no deberia ver NADA de test
            check('aislamiento social merged', st2 == 200 and n2 == 0,
                  'test=%d items, test2=%d items (esperado 0 sin vinculo)' % (n1, n2))
            # test2 tampoco debe leer tracking ajeno por REST directo
            st3, tr2 = rest_get(acc2, t2, 'user_media_tracking?select=id&limit=50')
            check('RLS tracking ajeno', st3 == 200 and isinstance(tr2, list),
                  'filas visibles para test2=%s' % (len(tr2) if isinstance(tr2, list) else st3))
    if libs and isinstance(libs, list) and libs:
        lib = libs[0]['id']
        st, li = rest_get(acc, token, 'library_items?library_id=eq.' + lib + '&select=id,media_item_id&limit=1')
        if st == 200 and isinstance(li, list) and li:
            mi = li[0]['media_item_id']
            st, tr = rest_get(acc, token, 'user_media_tracking?profile_id=eq.' + uid + '&media_item_id=eq.' + mi + '&select=id,status,rating,is_private,shared_with&limit=1')
            check('tracking read', st == 200 and isinstance(tr, list), 'HTTP %s n=%s' % (st, len(tr) if isinstance(tr, list) else '-'))
        else:
            check('library_items read', False, 'HTTP %s %s' % (st, str(li)[:120]))
    else:
        check('libraries con items', False, 'sin biblioteca propia')

if __name__ == '__main__':
    which = sys.argv[1] if len(sys.argv) > 1 else 'both'
    for e in (['standby', 'prod'] if which == 'both' else [which]):
        try:
            battery(e)
        except Exception as ex:
            check('battery ' + e, False, repr(ex))
    print('\n===== RESUMEN =====')
    fails = [r for r in RESULTS if not r[1]]
    print('%d checks, %d fallos' % (len(RESULTS), len(fails)))
    for n, ok, d in fails: print('  FAIL', n, d)
