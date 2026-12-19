# Échecs en classe

Une couche « classe » par-dessus Lichess pour les élèves d'une école primaire. Le brief complet et les règles sont dans [CLAUDE.md](CLAUDE.md).

## Démarrer

```sh
nvm use                      # Node 24
npm install
cp .env.example .env.local   # puis renseigner les URLs Neon (région Frankfurt)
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

## Licence

Le plateau utilise `chessground` (GPL-3) : le dépôt sera publié sous GPL-3.
