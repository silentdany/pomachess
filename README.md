# PomaChess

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

### Tests de bout en bout (sans compte Lichess)

`e2e/` contient un faux Lichess (`mock-lichess.mjs` : OAuth, défis, Board API, équipe, suisses) et des scénarios qui pilotent l'appli comme des navigateurs (`scenarios.mjs`, `scenarios-jeu.mjs`). Les numéros suivent le plan de test.

1. Créer une branche Neon de test, **jamais** la base principale : les scénarios effacent et recréent l'école `mockclub`.
2. Écrire hors du dépôt un fichier `~/.pomachess-e2e.env`, valeurs entre apostrophes :
   ```
   DATABASE_URL='postgresql://…@ep-xxx-pooler…/pomachess?sslmode=require'
   E2E_DB_HOST='ep-xxx'
   ```
3. Lancer le faux Lichess (port 4100) et la copie de l'appli (port 3001) :
   ```
   bash e2e/start.sh            # SKIP_BUILD=1 pour réutiliser le dernier build
   ```
4. Dans un autre terminal :
   ```
   set -a; source ~/.pomachess-e2e.env; set +a; node e2e/scenarios.mjs
   ```

Garde-fous : `start.sh` et les scénarios s'arrêtent si `DATABASE_URL` ne vise pas `E2E_DB_HOST`, ou vise la base de `.env.local`. `LICHESS_URL` n'est accepté que s'il pointe vers `localhost` : en production, les tokens ne partent que vers lichess.org. Pour essayer l'appli à la main contre le faux Lichess, ouvrir http://localhost:3001 : la page de consentement propose un bouton par compte de test.

## Licence

PomaChess est un logiciel libre sous licence GNU GPL version 3 (voir [`LICENSE`](LICENSE)). Le plateau utilise `chessground`, lui aussi sous GPL-3.
