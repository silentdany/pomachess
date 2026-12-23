# PomaChess

Nom du site : **PomaChess** (pomachess.accura.dev). Logo : un pion sur un damier 2 × 2, couleurs inversées case par case (`src/components/logo.tsx`, `src/app/icon.svg`).

Plateforme d'échecs pour les élèves d'une école primaire. Les enfants jouent chez eux, entre copains de l'école, sous la responsabilité de leurs parents. Le maître organise des groupes, des règles et des tournois.

L'appli est une couche "classe" par-dessus Lichess. Lichess garde les comptes, les parties et la modération. Nous, on gère seulement les groupes, les règles et l'interface.

Maquettes : https://claude.ai/artifact/FDGRecNi4FduN2uHGvNeDi
- Page "Écrans élèves" : Ma classe, Partie
- Page "Espace maître" : Tableau de bord, Groupe, Événement

## Règles non négociables

1. **Aucune communication entre utilisateurs.** Pas de chat, pas de messages, pas de commentaires, aucun champ texte libre côté élève. La Board API expose le chat : ne jamais l'implémenter.
2. **Aucune donnée personnelle chez nous.** On stocke uniquement des identifiants Lichess (pseudos), des noms de groupes et des réglages. Jamais de prénom, d'email, d'âge, de partie ni d'historique de coups. Le lien pseudo vers vrai élève reste chez le maître, hors appli.
3. **Pas de tokens Lichess en base.** Le token vit dans un cookie httpOnly chiffré, côté navigateur. Jamais en clair dans les logs.
4. **Pas d'aide moteur pendant une partie.** Le fair-play Lichess l'interdit. Stockfish uniquement en analyse après la partie, et seulement si on l'ajoute plus tard.
5. **Pas de classement visible par les élèves.** Les élèves voient leur progression et l'objectif commun de la classe. Les classements de tournoi sont réservés aux maîtres.
6. **Hébergement en UE.** Neon en région Frankfurt, Vercel en région `fra1` pour les fonctions.

## Architecture

### Lichess

- **Comptes élèves** : créés par le maître via Lichess Classes, avec le kid mode. On ne crée jamais de compte.
- **Connexion** : OAuth Lichess en PKCE. Le serveur vérifie le token avec `GET /api/account` et récupère l'id Lichess. C'est notre seule identité.
- **Scopes** (noms vérifiés dans la spec OpenAPI Lichess, voir `src/lib/lichess.ts`) : demander le minimum par espace. Élève : `board:play`, `challenge:read`, `challenge:write`, `tournament:write` (rejoindre ou quitter un suisse). Maître : en plus `team:read`, `team:lead`, `challenge:bulk` (inutilisé pour l'instant) et `tournament:write` (création des suisses). L'espace est choisi à la connexion (« Entrer avec Lichess » ou « Espace maître ») ; le droit maître vient seulement de la table `staff`.
- **Création d'une école (décidé)** : un maître sans école, entré par « Espace maître », arrive sur `/maitre/ecole`. Il colle le lien de son club ; le serveur lit la fiche publique de l'équipe (`GET /api/team/{id}`, sans token) et n'accepte que si le maître en est chef et si l'équipe est fermée (`open: false`). Puis il crée l'école et la ligne `staff` (rôle `teacher`) ensemble. Un club ne se relie qu'à une seule école. On ne stocke que le nom, l'id du club et le fuseau.
- **Collègues (décidé)** : dans « Réglages de l'école », le maître qui a créé l'école (`teacher`) donne l'accès à un collègue par son pseudo ou le lien de son profil (`co_teacher`). Le collègue doit déjà être chef du club sur Lichess (lu sur la fiche publique de l'équipe), sinon son token ne lirait ni le roster ni les demandes. Un compte n'est maître que d'une seule école. Le collègue a les mêmes droits, sauf gérer l'équipe. Retirer l'accès ne le retire pas des chefs du club.
- **Session** : cookie `session` httpOnly, chiffré en AES-256-GCM (`SESSION_SECRET`), 30 jours au plus. Déconnexion = révocation du token (`DELETE /api/token`). Client OAuth non enregistré, `client_id` = `pomachess`, retour sur `/auth/callback`.
- **User-Agent** : obligatoire sur chaque appel à Lichess.
- **Club de l'école** : une équipe Lichess fermée. Roster via l'API Teams (membres, demandes d'adhésion, retrait).
- **Liste des copains (décidé)** : la liste des membres d'une équipe fermée est privée (401 sans `team:read`, vérifié sur l'équipe de test `pomarez`). Les élèves ne lisent donc jamais le roster Lichess : leur grille vient de nos tables `groups` / `members`, remplies par le maître. Pas de `team:read` côté élève. Seul le maître lit le roster Lichess.
- **Demandes d'adhésion** : `GET /api/team/{id}/requests` (`team:read`), accepter ou refuser par `POST .../request/{userId}/accept|decline` (`team:lead`). Une demande porte un champ `message` en texte libre écrit par l'enfant : on ne le lit ni ne l'affiche jamais (règle 1). Le maître n'ajoute à un groupe que des membres du club (vérifié côté serveur).
- **Défis** : `POST /api/challenge/{username}` entre membres autorisés. Le flux `GET /api/stream/event` reçoit les défis entrants et les débuts de partie.
- **Flux (vérifié)** : un seul `stream/event` actif par token (en ouvrir un ferme l'autre) ; à l'ouverture, Lichess renvoie tous les défis et parties en cours ; keep-alive toutes les 7 s. Notre route `/api/evenements` relaie ce flux (le token reste côté serveur) et se ferme avant la limite de durée Vercel ; le client rouvre aussitôt. Un défi créé sans `keepAliveStream` expire en 20 s : `/api/defi` garde la connexion ouverte pendant l'attente. L'id de la partie est celui du défi.
- **Filtrage des défis** : quand l'appli est ouverte, refuser automatiquement (`POST /api/challenge/{id}/decline`) tout défi venant d'un joueur hors du périmètre autorisé. Ça ne protège que si l'appli est ouverte : le dire dans la doc parents.
- **Jeu** : Board API. `GET /api/board/game/stream/{id}` pour l'état, `POST /api/board/game/{id}/move/{uci}` pour jouer, plus abandon et nulle.
- **Flux de partie (vérifié dans la spec)** : la première ligne est toujours `gameFull`, donc on peut fermer et rouvrir sans rien perdre ; Lichess ferme le flux à la fin de la partie. Coups en UCI, roque parfois noté roi vers tour (`e1h1`). Pendules en millisecondes. Le flux contient des `chatLine` : notre relais `/api/partie/[id]/flux` les jette et ne transmet que les champs utiles au plateau. Il refuse aussi une partie contre un joueur hors du périmètre. Avant le premier coup de chacun : `abort` (partie annulée) au lieu d'abandonner. Si l'adversaire part, `opponentGone` donne le délai avant `claim-victory`.
- **Cadences** : la Board API accepte rapide, classique et correspondance. Le blitz passe seulement pour les défis directs, contre l'IA et en bulk pairing (non utilisé). Cadences proposées : 10 et 15 min (défis directs), 30 min.
- **Rondes (décidé)** : le bulk pairing exige le token OAuth de chaque joueur, envoyés ensemble par le serveur : impossible sans stocker les tokens (règle 3). Une ronde est donc une série de défis directs. Le maître coche les élèves présents, l'appli tire les paires au hasard et garde les tables (`event_pairings` : pseudos et id de partie, rien d'autre). Sur « Ma classe », les Blancs lancent le défi (`/api/defi` avec `ronde`), les Noirs l'acceptent. Un défi de ronde passe outre le périmètre et les horaires. Les deux élèves doivent avoir l'appli ouverte. Résultats lus en direct (`POST /api/games/export/_ids`, sans token, parties en cours comprises), jamais stockés. Une seule ronde en cours par école.
- **Tournois suisses** : créés par le maître sur Lichess dans l'équipe, sans chat (`chatFor=0`), non classés, réservés aux élèves des groupes choisis hors pause (`conditions.allowList`). Chaque élève rejoint ou quitte (`/join`, `/withdraw`) avec son propre token depuis « Ma classe ». Les parties démarrent seules et arrivent par `stream/event`. Le relais de partie accepte un adversaire hors périmètre s'il vient d'un événement de l'école (table de ronde, ou `tournamentId` d'un suisse de ses groupes). Le classement (`/api/swiss/{id}/results`) n'est affiché qu'aux maîtres.
- **Rate limit** : une seule requête à la fois par token. Sur un 429, attendre une minute avant de réessayer. Prévoir une file côté client. Côté serveur, `src/lib/lichess.ts` sérialise les appels par token et, après un 429, fait échouer tout de suite les appels de la même file pendant une minute (dans un même processus seulement). Chaque 429 est journalisé (méthode et début du chemin, jamais de token ni de pseudo).

### Vérifié dans le code de Lichess (23/12/2026, à confirmer avec de vrais comptes)

- **Lichess Classes** : pas d'API pour lire une classe. Mais une classe peut avoir une **équipe** (case « Make a Lichess team for this class » dans ses réglages) : même id que la classe (8 caractères, **majuscules et minuscules comptent**), élèves ajoutés tout seuls, fermée, membres cachés, ni chat ni forum, enseignants chefs. PomaChess accepte le lien de la classe ou celui d'un club (`teamIdFrom`). 100 élèves au plus par classe.
- Les enseignants n'ont **pas** le droit de lire les demandes d'adhésion d'une équipe de classe : Lichess répond 400. `readClub` n'y voit pas une panne (`src/lib/staff.ts`). Textes et libellés exacts : `src/lib/lichess-class.ts`.
- **Messages entre élèves** : la case « Permettre les messages entre élèves » de la classe laisse les élèves s'écrire sur lichess.org, même en mode enfant. Décochée par défaut. Le dire au maître partout où l'on parle de créer la classe (règle 1).
- Mode enfant : le chat et le forum d'équipe sont bloqués. Rien ne bloque une demande pour rejoindre un club.
- `gameFull.tournamentId` ne concerne que les arènes. Pour un suisse, l'id est `swissId`, dans l'événement `gameStart` seulement : c'est la recherche en base de `eventGameAllowed` qui autorise la partie. Le faux Lichess des tests fait pareil.
- Un élève connecté par l'API (flux d'événements ouvert) apparaît bien en ligne.

## Stack

- Next.js (App Router), TypeScript strict
- Déploiement Vercel, région `fra1`
- Neon Postgres (Frankfurt), driver `@neondatabase/serverless`, ORM Drizzle
- Une branche Neon par PR pour tester les migrations
- En-têtes de sécurité (CSP sans nonce, `frame-ancestors 'none'`, etc.) dans `next.config.ts`. Le navigateur ne parle qu'à notre domaine.
- CI GitHub (`.github/workflows/ci.yml`) : classes CSS (`npm run check:css`), types, lint, build. Les scénarios e2e restent en local. Dependabot pour npm et les actions.
- Plateau : `chessground` (GPL-3, donc le repo sera open source) et `chess.js` pour les règles côté client
- Pas de librairie UI lourde. CSS simple avec des variables.
- Node 24 (`.nvmrc`). Dans WSL, charger nvm avant npm : `source ~/.nvm/nvm.sh && nvm use`.

@AGENTS.md

## Base de données

```
schools       id, name, lichess_team_id, timezone, weekly_goal (int, 1 à 500), created_at
staff         lichess_id, school_id, role ('teacher' | 'co_teacher')
groups        id, school_id, name, slot_label
members       lichess_id, group_id, paused (bool), joined_at
group_rules   id, school_id, group_id (null si scope 'school'), scope ('group' | 'school'),
              clocks (int[] minutes), play_from (time), play_until (time), weekend (bool),
              open_to_school (bool)
events        id, school_id, kind ('round' | 'swiss'), lichess_id (suisse seulement), name,
              clock_minutes, starts_at, status, created_at
event_groups  event_id, group_id                  (groupes invités à un suisse)
event_pairings event_id, board, white, black (null = exempt), game_id
```

Source de vérité : `src/db/schema.ts`. Migrations dans `drizzle/`, générées par `npm run db:generate`, jamais écrites à la main.

- `lichess_id` est toujours l'id Lichess en minuscules (contrainte en base).
- `timezone` : les horaires `play_from` / `play_until` sont en heure locale de l'école.
- `group_rules` : une règle par groupe, au plus une règle d'école. Horaires nuls = pas de limite. `clocks` limité à 10, 15 et 30.
- Un groupe sans règle propre suit la règle d'école. Sans règle d'école non plus : son groupe seulement, toutes les cadences, à toute heure, week-end compris (`NO_RULE` dans `src/lib/rules.ts`).
- `open_to_school` (« Qui peut-on défier ? Toute l'école ») : un élève dont un groupe est ouvert peut défier les élèves de l'école dont un groupe est ouvert aussi. La relation reste symétrique.
- Application (`src/lib/rules.ts`, logique pure et testée ; `src/lib/perimeter.ts` lit la base) : cadences = union de ses groupes, puis intersection avec celles du copain ; peut jouer maintenant si au moins une de ses règles l'autorise à l'heure locale de l'école ; `open` si un de ses groupes est ouvert. Un défi n'est possible que si les deux élèves peuvent jouer maintenant. Le périmètre est relu à chaque défi reçu.
- L'historique des parties (« Mes parties ») se lit en direct sur Lichess et n'est jamais stocké.
- Activité (`src/lib/activity.ts`, logique pure dans `activity-logic.ts`) : parties des 30 derniers jours de chaque élève, lues sans token (`GET /api/games/user/{id}`), un appel par élève, mises en cache par école avec `"use cache"` (10 min, jamais en base). Elles donnent l'objectif commun (parties entre élèves de l'école depuis lundi 0 h, heure de l'école, sur `weekly_goal`), les colonnes « Parties (7 j) » et « Dernière partie » d'un groupe, et « À surveiller » (pas de partie depuis 14 jours). Les parties annulées ne comptent pas. Ces lectures sont dans des `<Suspense>` : la page n'attend pas Lichess.

Un élève peut appartenir à plusieurs groupes. Les règles appliquées sont les plus permissives de ses groupes, sauf `paused` qui bloque tout.

Les règles sont appliquées dans notre appli : liste des copains visibles, boutons de défi, cadences proposées, refus automatique hors horaires. Elles ne s'appliquent pas sur lichess.org directement.

## Écrans

### Élève (tablette d'abord, puis téléphone)

1. **Connexion** : un seul bouton "Entrer avec Lichess".
   - **Découverte** (`src/app/bienvenue.tsx`) : quatre écrans dessinés à la première visite, puis à la demande par le bouton « ? » de l'en-tête. Le souvenir « déjà vu » reste dans le navigateur (localStorage), jamais en base.
2. **Ma classe** : l'échiquier des copains. On touche une case, le panneau jaune (à droite, ou en bas sur téléphone) montre le copain, le temps et un bouton Défier. Puis l'attente, la réponse, ou pourquoi ce n'est pas possible. Objectif commun : un pion avance sur huit cases et devient dame.
3. **Défi reçu** : plein écran, Oui ou Pas maintenant.
4. **Partie** : plateau en pleine hauteur, bandeau jaune pour celui qui doit jouer, derniers coups, Proposer nulle et Abandonner (avec confirmation). Pas de lien « retour » pendant la partie. Mention "Pas de messages pendant les parties."
5. **Fin de partie** : dans le panneau, la position reste visible. Petite fête en cas de victoire, « Bien joué ! » et le nombre de coups tenus en cas de défaite, Rejouer.
6. **Mes parties** : historique simple, revue coup par coup.

### Maître (ordinateur, responsive)

0. **Créer votre école** (`/maitre/ecole`) : trois étapes (une classe Lichess, deux cases à régler, le lien de la classe) et le formulaire. Un club fermé marche aussi.
1. **Tableau de bord** : chiffres de la semaine, groupes avec activité, demandes d'adhésion, élèves qui décrochent, prochain événement. Tant que l'école n'est pas prête, une liste « Mise en route » se coche d'après l'état réel (membres du club, groupes, élèves placés).
2. **Groupe** : tableau des élèves (parties sur 7 jours, dernière partie, statut, pause / réactiver) et règles du groupe.
3. **Événement** : appariements de la ronde, résultats en direct, classement provisoire (maîtres seulement).
4. **Mot aux familles** (`/maitre/familles`) : une page A4 à imprimer, vouvoiement, avec l'adresse du site, le club, les horaires de l'école, ce que l'appli garantit et ses limites (règles seulement dans l'appli, refus des défis seulement appli ouverte).

### Public

- **Mode d'emploi** (`/aide`) : page sans connexion, liée depuis l'accueil et le menu maître. Étapes du maître, étapes de l'élève, « Bon à savoir » (limites).
- **Mentions légales** (`/mentions-legales`) et **Confidentialité** (`/confidentialite`) : éditeur particulier anonyme (LCEN art. 6, III, 2), contact `dany@accura.dev` (`src/lib/site.ts`), hébergeur Vercel. La page Confidentialité décrit ce qui est stocké, les cookies et les prestataires : la relire à chaque changement du schéma, des cookies ou des prestataires. Pied de page commun : `src/app/aide/public-shell.tsx`.

## Design

- **L'idée** : chaque élève est une pièce d'échecs avec un visage, tirée de son pseudo (`src/lib/pieces.ts`, `Avatar`, `Face`). Yeux ouverts : il est là. Yeux baissés : il joue. Yeux fermés et pièce pâle : pas là. Toujours avec le mot écrit à côté. La classe est un échiquier, un copain par case.
- Le même dessin sert aux pièces du plateau, sans visage (`ChessPiece`, et `pieces.css` généré par `node scripts/pieces.mjs`).
- Police : Lexend (Google Fonts), titres en 800.
- **Trois surfaces** (jetons dans `src/app/globals.css`, les composants ne connaissent que les jetons) :
  - `papier`, par défaut (maître, pages publiques, fenêtres) : fond `#F2F5F0`, cartes `#FFFFFF`, lignes `#DCE4DB`, vert `#163A2C`, texte `#12251C`, secondaire `#4C5E54`
  - `.feutre` (écrans élève) : fond `#163A2C`, cartes `#1F4A39`, texte `#F6F1E2`, secondaire `#D6E3D9`, contours `#6E917F`
  - `.soleil` (ce qui attend une réponse : copain choisi, défi reçu, à toi de jouer, fin de partie) : fond `#F6D06B`
  - action principale : jaune `#F6BE3B` sur le feutre, vert sur le papier et le soleil
  - échiquier : `#F3EAD3` / `#7FA980`, dernier coup `#F7DE92` / `#D9BE5C`, sélection `#F6C443`, échec `#F0805F`
- Un seul gros bouton par écran côté élève. Cibles tactiles de 44 px minimum, boutons principaux de 60 à 76 px.
- Contraste texte 4.5:1 minimum. Rien ne se lit par la couleur seule.
- `prefers-reduced-motion` : plus aucune animation.
- La position finale reste visible en fin de partie. Confettis seulement pour une victoire.
- **Colonne vertébrale (espace maître et pages publiques)** : pas de cartes posées librement. Une page = un en-tête souligné d'un filet vert, puis des rangées (`.spine-row` dans `globals.css`, `.card` dans `maitre.module.css`) : titre et courte note dans la colonne de gauche (`--spine`), contenu à droite, filets entre rangées et filet vertical continu. Listes et tableaux dans un cadre blanc à lignes (`.rows`). Rayons sobres (4 à 12 px), pas de dégradés décoratifs, pas de liseré d'un seul côté.
- Côté maître : ce qui attend une action d'abord. Un pion par élève (plein : a joué ces 7 jours). Les règles se lisent en une phrase pendant qu'on les règle.
- Classes communes (`.btn`, `.pill`, `.notice`, `.choice`, `.switch`, `.dialog`) dans `globals.css`, icônes dans `src/components/icon.tsx`. `EleveShell` donne l'en-tête et les onglets du téléphone.

## Ton et textes

- Interface en français, tutoiement côté élève, vouvoiement côté parents.
- Phrases très courtes. Un ou deux mots par bouton. Les plus jeunes lisent mal : préférer les icônes et les gros boutons.
- Côté maître, ton simple et direct.

## Ordre de travail

1. Repo Next.js, Drizzle, connexion Neon, première migration.
2. OAuth Lichess en PKCE, session, page "Ma classe" avec la liste brute des membres de l'équipe.
3. Défis entre deux comptes de test, flux d'événements, refus automatique hors périmètre.
4. Plateau chessground branché sur la Board API, partie complète de bout en bout.
5. Espace maître : groupes, membres, règles.
6. Application des règles côté élève (visibilité, cadences, horaires, pause).
7. Rondes (défis appariés par l'appli), puis tournoi suisse.
8. Fin de partie, Mes parties, objectif de classe.

Tester avec deux ou trois comptes Lichess de test créés par Dany, jamais avec des comptes d'élèves.

## Hors périmètre pour la V1

- Chat ou réactions de toute sorte
- Notifications push
- Analyse moteur
- Application mobile native (le web responsive suffit)
