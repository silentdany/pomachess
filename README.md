# Échecs en classe

Une couche « classe » par-dessus Lichess pour les élèves d'une école primaire. Le brief complet et les règles sont dans [CLAUDE.md](CLAUDE.md).

## Démarrer

```sh
nvm use                      # Node 24
npm install
cp .env.example .env.local   # URLs Neon (Frankfurt) et SESSION_SECRET (openssl rand -base64 32)
npm run db:migrate
npm run dev
```

## Scripts

| Script | Rôle |
| --- | --- |
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm run lint` / `npm run typecheck` | Vérifications |
| `npm run db:generate` | Génère une migration depuis `src/db/schema.ts` |
| `npm run db:migrate` | Applique les migrations (connexion directe `DATABASE_URL_UNPOOLED`) |
| `npm run db:studio` | Explorer la base |
| `npm run school:add -- --team <id> --name "<nom>" --teacher <pseudo>` | Déclare une école (équipe Lichess) et son maître, en attendant l'espace maître |
| `npm run group:add -- --team <id> --group "<nom>" --members a,b` | Crée un groupe et y ajoute des élèves, en attendant l'espace maître |

## Tester

Plan de test complet du MVP : [docs/plan-de-test.md](docs/plan-de-test.md).

## Licence

Le plateau utilise `chessground` (GPL-3) : le dépôt sera publié sous GPL-3.
