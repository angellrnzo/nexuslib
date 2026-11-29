#!/usr/bin/env python3
"""Test sintético del bulk import RPC vía REST API contra standby."""
import os
import sys
import json
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ENV_FILE = os.path.join(ROOT, "_local", "supabase_credentials.env")

def load_env():
    env = {}
    if os.path.exists(ENV_FILE):
        for line in open(ENV_FILE, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    return env

def main():
    env = load_env()
    url = env.get("SUPABASE_STANDBY_URL")
    anon_key = env.get("SUPABASE_STANDBY_PUBLISHABLE_KEY")
    
    if not url or not anon_key:
        sys.exit("Faltan credenciales de standby en _local")
    
    # Login con usuario de prueba
    email = "devin-test@nexuslib.dev"
    password = "TestNexus2026!"
    
    print(f"Login como {email}...")
    login_res = requests.post(
        f"{url}/auth/v1/token?grant_type=password",
        headers={"apikey": anon_key, "Content-Type": "application/json"},
        json={"email": email, "password": password}
    )
    
    if login_res.status_code != 200:
        print(f"Error login: {login_res.status_code} - {login_res.text}")
        sys.exit(1)
    
    session = login_res.json()
    access_token = session["access_token"]
    user_id = session["user"]["id"]
    print(f"Login OK - user_id: {user_id}")
    
    # Obtener biblioteca del usuario (via library_members)
    headers = {"apikey": anon_key, "Authorization": f"Bearer {access_token}"}
    libs_res = requests.get(
        f"{url}/rest/v1/library_members?select=library_id,libraries!inner(id,name,kind)&profile_id=eq.{user_id}",
        headers=headers
    )
    
    if libs_res.status_code != 200:
        print(f"Error obteniendo bibliotecas: {libs_res.text}")
        sys.exit(1)
    
    libs = libs_res.json()
    personal_libs = [l for l in libs if l.get('libraries', {}).get('kind') == 'personal']
    if not personal_libs:
        print("No hay bibliotecas personales")
        sys.exit(1)
    
    library_id = personal_libs[0]['libraries']['id']
    print(f"Biblioteca: {personal_libs[0]['libraries']['name']} ({library_id})")
    
    # Items de prueba por categoría
    test_items = [
        {
            "title": "Test Game 1",
            "category": "Juegos",
            "provider": "manual",
            "external_id": "test-game-1",
            "status": "in_progress",
            "rating": 8,
            "progress": "50%",
            "notes": "Test import juego"
        },
        {
            "title": "Test Movie 1",
            "category": "Peliculas_Series",
            "provider": "manual",
            "external_id": "test-movie-1",
            "status": "completed",
            "rating": 9,
            "progress": "1",
            "notes": "Test import película"
        },
        {
            "title": "Test Book 1",
            "category": "Libros",
            "provider": "manual",
            "external_id": "test-book-1",
            "status": "in_progress",
            "rating": 7,
            "progress": "120/300",
            "notes": "Test import libro"
        },
        {
            "title": "Test Manga 1",
            "category": "Mangas",
            "provider": "manual",
            "external_id": "test-manga-1",
            "status": "backlog",
            "rating": None,
            "progress": "0/10",
            "notes": "Test import manga"
        },
        {
            "title": "Test Collectible 1",
            "category": "Coleccionables",
            "provider": "manual",
            "external_id": "test-collectible-1",
            "status": "completed",
            "rating": 10,
            "progress": "1",
            "notes": "Test import coleccionable"
        }
    ]
    
    print(f"\nImportando {len(test_items)} items de prueba...")
    
    # Llamar al RPC vía REST API
    rpc_res = requests.post(
        f"{url}/rest/v1/rpc/bulk_import_library_items",
        headers={**headers, "Content-Type": "application/json"},
        json={"p_library_id": library_id, "p_items": test_items}
    )
    
    if rpc_res.status_code != 200:
        print(f"Error RPC: {rpc_res.status_code} - {rpc_res.text}")
        sys.exit(1)
    
    result = rpc_res.json()
    print(f"\nResultado del RPC:")
    print(f"  Total procesados: {result['total_processed']}")
    print(f"  Exitosos: {result['success_count']}")
    print(f"  Errores: {result['error_count']}")
    
    if result['errors']:
        print(f"\nErrores:")
        for err in result['errors']:
            print(f"  - Index {err['index']}: {err['title']} -> {err['error']}")
    
    # Verificar que los items se importaron
    print(f"\nVerificando items en la biblioteca...")
    items_res = requests.get(
        f"{url}/rest/v1/media_items?select=title,category,external_id&external_id=like.test-*",
        headers=headers
    )
    
    if items_res.status_code == 200:
        items = items_res.json()
        print(f"Items encontrados: {len(items)}")
        for item in items:
            print(f"  - {item['category']}: {item['title']} ({item['external_id']})")
    
    # Limpiar items de prueba
    print(f"\nLimpiando items de prueba...")
    
    # Eliminar tracking
    requests.delete(
        f"{url}/rest/v1/user_media_tracking?profile_id=eq.{user_id}",
        headers=headers,
        params={"media_item_id": "in.(select id from media_items where external_id like 'test-%')"}
    )
    
    # Eliminar library_items
    requests.delete(
        f"{url}/rest/v1/library_items?library_id=eq.{library_id}",
        headers=headers,
        params={"media_item_id": "in.(select id from media_items where external_id like 'test-%')"}
    )
    
    # Eliminar media_items
    requests.delete(
        f"{url}/rest/v1/media_items?external_id=like.test-*",
        headers=headers
    )
    
    print("Limpieza completada.")
    print("\nTest completado exitosamente")

if __name__ == "__main__":
    main()
