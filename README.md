## Database Migrations

A migration records database schema changes and applies them consistently across environments.

Database schema is managed using Drizzle ORM and Drizzle Kit.

### Migration Commands

Generate a migration:

```bash
npx drizzle-kit generate
```

Apply migrations to PostgreSQL:

```bash
npx drizzle-kit migrate
```

### Migration Structure

```text
drizzle/
├── meta/
│   ├── _journal.json
│   └── 0000_snapshot.json
└── 0000_skinny_umar.sql
```

Drizzle tracks applied migrations in the `__drizzle_migrations` table.

### Database Structure

The following screenshots show the migration history and database tables in DBeaver.

![Migration History](notlar/dbvear_migration.png)

![Database Tables](notlar/dbvear_table.png)

The complete database schema, including tables, columns, primary keys, foreign keys and relationships, is documented in the Draw.io ER diagram.

![Database ER Diagram](notlar/klip-dergi-schema.drawio.png)

# install fastify

npm install fastify

curl http://localhost:3000/people

curl -s http://localhost:3000/people | jq '.[0]'

curl -s "http://localhost:3000/people?search=nev" | jq '.[].name'

curl -s "http://localhost:3000/people?search=xyz123" | jq

curl -s "http://localhost:3000/people?topic=giri%C5%9F&search=nev" | jq

curl -s "http://localhost:3000/people?topic=giri%C5%9Fim" | jq '.[].name'

curl -s "http://localhost:3000/people?search=ULU" | jq '.[].name'

curl -i "http://localhost:3000/people/nevzat-aydin"

curl -i "http://localhost:3000/people/olmayan-kisi"

curl -sG "http://localhost:3000/suggestions" \
 --data-urlencode "search=a" | jq

curl -s "http://localhost:3000/topics" | jq

curl -i "http://localhost:3000/people?search=Elon"

curl -i "http://localhost:3000/people?search=%20Elon%20"

curl -i "http://localhost:3000/people?search[]=Elon"

curl -i "http://localhost:3000/people?search%5B%5D=Elon"

curl -i http://localhost:3000/people/elon-musk

curl -i http://localhost:3000/people/olmayan-kisi

npm run dev
