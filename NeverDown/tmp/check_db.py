import asyncio
import asyncpg

async def main():
    conn = await asyncpg.connect('postgresql://postgres:postgres@127.0.0.1:54322/postgres')
    try:
        rows = await conn.fetch('SELECT id, title, status FROM incidents ORDER BY created_at DESC LIMIT 5')
        if not rows:
            print('No incidents found.')
        for r in rows:
            print(f"Incident {r['id']} | Status: {r['status']} | Title: {r['title']}")
    except Exception as e:
        print(f'Error querying incidents: {e}')
    finally:
        await conn.close()

asyncio.run(main())
