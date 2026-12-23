# Plan de test du MVP

Session de test complète, avec de vrais comptes Lichess **de test** (jamais des comptes d'élèves). Compter environ 3 heures, ou deux sessions : sections 0 à 7, puis 8 à 12.

Chaque cas se lit ainsi : **action** → *attendu*. Cocher quand c'est bon. Sinon, noter l'écart en fin de document (section 13) avec le numéro du cas.

### Déjà vérifié sans compte Lichess (19/12/2026)

Une bonne partie du plan tourne déjà contre un faux Lichess local (voir `e2e/` et la section « Tests de bout en bout » du README) :

- 🤖 : le cas passe dans `e2e/scenarios.mjs` (79 scénarios, tous verts) ;
- 👀 : le rendu a été vérifié à l'écran sur la copie de test (bureau et téléphone).

Ces marques ne remplacent pas la session réelle : le faux Lichess suit la doc de l'API, pas forcément le vrai comportement. En session réelle, un cas 🤖 se vérifie vite. **Il reste surtout à faire avec de vrais comptes :**

- 1.1 à 1.4 : kid mode, équipe, et suisse joué par la Board API ;
- 2.4 et 2.5 : la vraie page de consentement, et la révocation visible sur lichess.org ;
- 5.3 : le défi qui expire au bout de 20 s ;
- 5.8 : le choix de la pièce à la promotion (côté serveur, la promotion passe) ;
- 9.1, 9.2, 9.6 et 9.7 sur le vrai Lichess : tournoi créé dans l'équipe, sans chat, non classé, liste fermée ;
- 10.4 (lundi 0 h) et 10.10 (limites de Lichess, aucun 429) ;
- 3.9, 7.8, 8.9, 11.5 et 11.7 : affichage maître sur téléphone, confirmation de fin de ronde, accessibilité.

## 0. Préparation

**Comptes**

| | Compte | Rôle |
| --- | --- | --- |
| A | MajorBaguette | Maître de l'école `pomarez`, et joueur |
| B | DanyTest | Élève |
| C | 3ᵉ compte de test, à créer | Élève hors groupe au début, en **kid mode** |

C sert à tester le périmètre, l'exempt d'une ronde, les demandes d'adhésion et « À surveiller ». Sans C, sauter les cas marqués **(C)**.

**Navigateurs** : un navigateur ou un profil par compte, car le cookie de session est par navigateur. Par exemple Chrome pour A, une fenêtre privée Chrome pour B, Firefox pour C. Ne pas ouvrir « Ma classe » deux fois avec le même compte : Lichess n'accepte qu'un flux d'événements par compte.

**Serveur** : `npm run dev`, sur http://localhost:3000. Pour la tablette et le téléphone, utiliser le mode appareil du navigateur (F12, icône tablette).

**Réduire les animations** : F12 → menu ⋮ → More tools → Rendering → « Emulate CSS media feature prefers-reduced-motion » → `reduce`.

**État de départ** (base Neon au 19/12/2026) :
- école `pomarez`, avec A comme maître ;
- groupes « Test » et « Test2 », contenant A et B ;
- une règle ;
- aucun événement.

## 1. Questions ouvertes de CLAUDE.md

- [ ] **1.1 (C)** Passer C en kid mode. Depuis C, demander à rejoindre l'équipe `pomarez`. → *La demande est possible.*
- [ ] **1.2 (C)** Une fois C dans l'équipe, ouvrir la page de l'équipe sur lichess.org avec C. → *Ni chat ni forum accessibles.*
- [ ] **1.3** Une partie de tournoi suisse se joue-t-elle sur notre plateau ? → Voir 9.6.
- [ ] **1.4** `gameFull` d'un suisse ne porte pas l'id du tournoi (lu dans le code de Lichess) : la partie doit quand même s'ouvrir. → Voir 9.7.
- [ ] **1.5** Créer une classe Lichess de test, cocher « Make a Lichess team for this class », coller le lien de la classe dans « Créer votre école » avec un compte maître sans école. → *École créée, élèves de la classe dans « Sans groupe », aucune demande d'adhésion affichée.*
- [ ] **1.6** Dans cette classe, vérifier que « Permettre les messages entre élèves » est décoché, et qu'un élève ne peut pas écrire à un autre sur lichess.org.

## 2. Connexion et session

- [ ] **2.1** 🤖 B : « Entrer avec Lichess ». → *Lichess demande seulement : jouer (board), lire et envoyer des défis, rejoindre des tournois. Retour sur « Ma classe ».*
- [ ] **2.2** 🤖 A : « Espace maître ». → *Lichess demande en plus la lecture et la gestion d'équipe. Arrivée sur le tableau de bord.*
- [ ] **2.3** 🤖 B : ouvrir http://localhost:3000/maitre. → *Renvoi vers « Ma classe » : B n'est pas dans `staff`.*
- [ ] **2.3b** 🤖 A entré par « Entrer avec Lichess » (côté élève), puis `/maitre`. → *« Vous êtes entré comme élève. Pour gérer les groupes, reconnectez-vous par l'espace maître. »*
- [ ] **2.4** 🤖 B : sur lichess.org, page de consentement, cliquer « Annuler ». → *Retour à l'accueil, message « Tu n'as pas dit oui sur Lichess. »*
- [ ] **2.5** 🤖 B : « Sortir ». → *Retour à l'accueil. Sur lichess.org → Préférences → Sécurité, l'accès « pomachess » a disparu (token révoqué).*
- [ ] **2.6** 🤖 Sans être connecté, ouvrir `/classe`, `/partie/abcdefgh`, `/mes-parties`, `/maitre`. → *Renvoi vers l'accueil.*

## 3. Espace maître : club, groupes, règles

- [ ] **3.1** 🤖 A : tableau de bord. → *Chiffres, groupes, demandes d'adhésion, « Activité », « Événements ».*
- [ ] **3.2 (C)** 🤖 C demande à rejoindre `pomarez` en écrivant un message. → *La demande apparaît sur le tableau de bord, **sans le message** (règle 1).*
- [ ] **3.3 (C)** 🤖 A : « Refuser ». C redemande. A : « Accepter ». → *C devient membre de l'équipe. Il apparaît dans « membres du club sans groupe ».*
- [ ] **3.4** 🤖 A : créer le groupe « Classe A », créneau « Mardi 16 h ». → *Le groupe apparaît.*
- [ ] **3.5 (C)** 🤖 Ajouter C à « Classe A ». Essayer aussi un pseudo Lichess hors du club (par exemple `lichess`). → *C est ajouté. L'autre pseudo est refusé : « Ces comptes ne sont pas dans le club : … »*
- [ ] **3.6** 🤖 Dans un groupe, « Pause » puis « Réactiver » sur un élève. → *La pastille passe de « Actif » à « En pause », puis revient.*
- [ ] **3.7** 🤖 « Retirer » un élève (avec confirmation). Puis supprimer « Test2 ». → *L'élève et le groupe disparaissent.*
- [ ] **3.8** 🤖 Réglages : modifier les règles de l'école. Dans un groupe : définir ses propres règles. → *Le groupe affiche ses règles. Un groupe sans règle propre affiche celles de l'école.*
- [ ] **3.9** Tableau de bord et groupe en largeur téléphone. → *Rien ne déborde. Le tableau défile horizontalement.*

## 4. « Ma classe » et règles côté élève

Placer A et B dans « Test ». Placer C seul dans « Classe A ».

- [ ] **4.1** 🤖 👀 B : « Ma classe ». → *Échiquier avec A sur une case. Statut lisible sans couleur : yeux ouverts « est là », yeux baissés « joue », yeux fermés « pas là ».*
- [ ] **4.2 (C)** 🤖 « Seulement son groupe » partout. → *B ne voit pas C, et C ne voit pas B.*
- [ ] **4.3 (C)** 🤖 « Toute l'école » sur « Classe A » seulement. → *Toujours invisibles l'un pour l'autre (relation symétrique).*
- [ ] **4.4 (C)** 🤖 « Toute l'école » aussi sur « Test ». → *B et C se voient.*
- [ ] **4.5** 🤖 Cadences : « Test » autorise 10 min et « Classe A » 15 min seulement. → *Entre B et C, aucune cadence commune : pas de bouton « Défier ». Avec une cadence commune, seule celle-ci est proposée.*
- [ ] **4.6** 🤖 « Limiter les horaires » sur une plage qui exclut l'heure actuelle, pour le groupe de B. → *Dans les 2 minutes, B voit « Ce n'est pas l'heure de jouer » et ne peut plus défier.*
- [ ] **4.7** 🤖 La même plage, mais pour le groupe de l'adversaire seulement. → *B voit « Pas maintenant » sur ce copain.*
- [ ] **4.8** 🤖 Week-end décoché (à tester un samedi ou un dimanche, par exemple le 19/12/2026). → *Même effet que 4.6.*
- [ ] **4.9** 🤖 Élève en pause. → *« Les parties sont en pause pour toi. Demande à ton maître. » Aucun copain affiché.*
- [ ] **4.10** 🤖 Élève dans deux groupes, l'un restrictif et l'autre permissif. → *Les règles les plus permissives s'appliquent (sauf la pause).*
- [ ] **4.11 (C)** 🤖 B a « Ma classe » ouvert. C (hors périmètre) défie B depuis lichess.org. → *Défi refusé automatiquement. B ne voit aucune bannière.*
- [ ] **4.12** 🤖 B a « Ma classe » ouvert, hors horaires. A (dans le périmètre) défie B depuis lichess.org. → *Refusé automatiquement aussi.*
- [ ] **4.13** 🤖 B a « Ma classe » fermé. A le défie depuis lichess.org. → *Le défi reste visible sur lichess.org. C'est la limite connue, à écrire dans la doc parents.*
- [ ] **4.14** 🤖 Aucun champ texte libre sur « Ma classe ». → *Rien à écrire nulle part (règle 1).*

## 5. Défi et partie

Revenir à des règles larges : 10, 15 et 30 min, sans horaires.

- [ ] **5.1** 🤖 A : « Défier » B, « 10 minutes ». → *A voit l'attente. B voit la bannière du défi reçu, puis « Oui » / « Pas maintenant ».*
- [ ] **5.2** 🤖 B : « Pas maintenant ». → *A est prévenu, et son bouton revient.*
- [ ] **5.3** Laisser un défi sans réponse plus de 20 s. → *Le défi reste valable (connexion gardée ouverte), ou A est prévenu proprement.*
- [ ] **5.4** 🤖 B : « Oui ». → *A et B arrivent sur la partie, chacun de son côté du plateau.*
- [ ] **5.5** 👀 Plateau : dernier coup surligné, pendule active en jaune, « À toi de jouer ! », mention « Pas de messages pendant les parties. ».
- [ ] **5.6** 🤖 👀 Avant tout coup : « Annuler la partie » (avec confirmation). → *« Partie annulée », « Personne n'a perdu. »*
- [ ] **5.7** 🤖 Nouvelle partie. Petit et grand roque, prise en passant, échec. → *Tout passe, la case du roi en échec est marquée.*
- [ ] **5.8** 🤖 Promotion. → *« Choisis ta pièce », avec Cavalier possible. La pièce choisie apparaît.*
- [ ] **5.9** 🤖 « Proposer nulle ». → *L'autre voit « Accepter » / refuser. Si refusée, la partie continue. Si acceptée : « Partie nulle ».*
- [ ] **5.10** 🤖 Recharger la page en pleine partie. → *La position et les pendules reviennent.*
- [ ] **5.11** 🤖 A ferme son onglet en pleine partie. → *B voit « Tu pourras gagner dans N s s'il ne revient pas. », puis « Gagner la partie ».*
- [ ] **5.12** 🤖 👀 « Abandonner » avec confirmation (« Tu perdras cette partie. »). → *Fin de partie.*
- [ ] **5.13** 🤖 F12 → Network, sur `/api/partie/<id>/flux`. → *Aucune ligne de chat dans le flux reçu.*
- [ ] **5.14 (C)** 🤖 C ouvre l'URL `/partie/<id>` d'une partie entre A et B. → *« Cette partie ne se joue pas ici. »*

## 6. Fin de partie

- [ ] **6.1** 👀 Gagner une partie. → *« Tu as gagné ! », des confettis tombent une fois. La position finale reste visible.*
- [ ] **6.2** 👀 La même chose avec `prefers-reduced-motion: reduce`. → *Pas d'animation, le reste est identique.*
- [ ] **6.3** 👀 Perdre. → *« Bien joué ! », qui a gagné et combien de coups tenus, sans mot dur.*
- [ ] **6.4** Nulle. → *🤝 « Partie nulle », « Bien joué tous les deux ! »*
- [ ] **6.5** 👀 Partie annulée. → *Pas de bouton « Revoir la partie ».*
- [ ] **6.6** 🤖 « Rejouer ». → *« Ma classe » s'ouvre avec cet adversaire déjà choisi dans le panneau.*
- [ ] **6.7** 🤖 « Rejouer » alors que l'adversaire vient d'être mis en pause. → *« Ma classe » sans choix ouvert.*
- [ ] **6.8** 👀 « Revoir la partie ». → *La revue s'ouvre (section 7).*

## 7. Mes parties

- [ ] **7.1** 🤖 « Ma classe » → « Mes parties ». → *Les 20 dernières parties : icône, « Gagnée / Perdue / Nulle / Annulée » contre X, date, cadence.*
- [ ] **7.2** 🤖 Une partie annulée. → *Non cliquable.*
- [ ] **7.3** 🤖 Une partie contre l'ordinateur jouée sur lichess.org. → *« contre Ordinateur niveau N ».*
- [ ] **7.4** 👀 Revue : ⏮ ◀ ▶ ⏭, flèches du clavier, Début et Fin, clic sur un coup. → *Le plateau suit. Le coup courant est en jaune, la phrase « Coup N · Blancs : … » est à jour.*
- [ ] **7.5** 👀 Notation. → *En français : C, F, T, D, R (« Fb5 », « a8=D+ »).*
- [ ] **7.6** 👀 Avec les Noirs. → *Le plateau est retourné.*
- [ ] **7.7** 🤖 Ouvrir `/mes-parties/<id>` d'une partie où l'on ne joue pas. → *Page introuvable.*
- [ ] **7.8** Revue en largeur tablette et téléphone. → *Le plateau tient à l'écran, les boutons font au moins 44 px.*

## 8. Rondes

Il faut 3 élèves présents (A, B, C) pour voir un exempt.

- [ ] **8.1** 🤖 A : Événements → nouvelle ronde, cocher les présents, cadence 10 min, « Apparier et lancer ». → *Tables tirées au hasard. Avec 3 élèves, un « Exempt ».*
- [ ] **8.2** 🤖 Essayer de lancer une 2ᵉ ronde. → *« Une ronde est en cours. Terminez-la avant d'en lancer une autre. »*
- [ ] **8.3** 🤖 Les Blancs, sur « Ma classe » : bannière « Ta partie de la ronde », « Jouer ». Les Noirs : « Attends son défi. » → *Le défi arrive chez les Noirs, couleur et cadence de la ronde.*
- [ ] **8.4** 🤖 Mettre d'abord les Noirs hors horaires et hors périmètre. → *Le défi de ronde passe quand même.*
- [ ] **8.5** 🤖 Fermer l'onglet de partie, revenir sur « Ma classe ». → *« Reprendre ».*
- [ ] **8.6** 🤖 Page de l'événement. → *Résultats en direct après rechargement. « Classement provisoire » marqué « Visible par les maîtres seulement ».*
- [ ] **8.7** 🤖 L'exempt. → *« Pas d'adversaire pour toi cette ronde. Attends la suivante. »*
- [ ] **8.8** 🤖 Fin de partie. → *« Ta partie de la ronde est finie. Bravo ! » Aucun classement côté élève.*
- [ ] **8.9** « Terminer la ronde » avec une partie en cours. → *Confirmation « Des parties ne sont pas finies. Terminer quand même ? »*
- [ ] **8.10** 🤖 « Supprimer » la ronde. → *Elle disparaît (tables comprises).*

## 9. Tournoi suisse

A doit être chef (leader) de l'équipe `pomarez` sur Lichess.

- [ ] **9.1** 🤖 A : nouveau tournoi suisse, groupes invités, cadence, nombre de rondes, intervalle manuel, « Créer le tournoi ». → *Le tournoi existe sur lichess.org dans l'équipe.*
- [ ] **9.2** 🤖 Sur lichess.org. → *Chat fermé, partie non classée, seuls les élèves des groupes choisis (hors pause) peuvent entrer.*
- [ ] **9.3** 🤖 B se déconnecte puis se reconnecte une fois, pour le nouveau droit « tournois ». → *Bannière « Tournoi », bouton « Participer ».*
- [ ] **9.4** 🤖 « Participer », puis « Je m'arrête », puis « Participer ». → *« Tu participes. Garde cette page ouverte… » Vérifier que ce texte s'affiche **avant** le début (non vérifié).*
- [ ] **9.5** 🤖 Un élève en pause ou hors des groupes invités. → *Il ne peut pas entrer (refus de Lichess).*
- [ ] **9.6** 🤖 Départ du tournoi : « Ma classe » ouvert. → *La partie démarre seule et s'ouvre sur notre plateau. Point clé : Board API et cadence rapide.*
- [ ] **9.7 (C)** 🤖 Inviter un groupe que B ne peut pas défier d'habitude. → *Si B et C s'affrontent, la partie s'ouvre quand même.*
- [ ] **9.8** 🤖 A : page du tournoi. → *Statut, classement (maîtres seulement), « Lancer la ronde suivante », « Arrêter le tournoi ».*
- [ ] **9.9** 🤖 Côté élève, pendant et après. → *Aucun classement nulle part.*

## 10. Objectif de la classe et chiffres du maître

Les chiffres sont gardés en cache 10 minutes : après une partie, attendre jusqu'à 10 minutes avant de conclure.

- [ ] **10.1** 🤖 « Ma classe ». → *« Objectif de la classe », barre, « N sur 20 ». Elle s'affiche d'abord avec « On compte les parties… », sans bloquer la page.*
- [ ] **10.2** 🤖 Après une partie terminée entre deux élèves de l'école. → *+1, et « dont N parties pour toi ».*
- [ ] **10.3** 🤖 Une partie annulée, ou contre l'ordinateur ou un inconnu. → *Pas comptée.*
- [ ] **10.4** Lundi 0 h (heure de Paris). → *Le compteur repart à 0.*
- [ ] **10.5** 🤖 Réglages → « Objectif de la classe » : essayer 0, puis 501, puis 35. → *0 et 501 refusés, « Un nombre de 1 à 500. » 35 enregistré, la barre passe sur 35.*
- [ ] **10.6** 🤖 Objectif atteint (le mettre à 1). → *« bravo, c'est gagné ! »*
- [ ] **10.7** 🤖 Tableau de bord → « Activité ». → *« N / objectif parties entre élèves cette semaine ».*
- [ ] **10.8 (C)** 🤖 C n'a pas joué depuis 14 jours. → *C figure dans « À surveiller ».*
- [ ] **10.9** 🤖 Page d'un groupe. → *Colonnes « Parties (7 j) » et « Dernière partie » (« Aujourd'hui », « Hier », « Il y a N jours », « Pas depuis 30 jours »).*
- [ ] **10.10** Log du serveur de dev pendant ces pages. → *Aucun 429 de Lichess. Pour une vraie classe d'environ 25 élèves, c'est 25 appels toutes les 10 minutes : à surveiller.*

## 11. Règles non négociables (contrôle transversal)

- [ ] **11.1** 🤖 Parcourir tous les écrans élève. → *Aucun chat, aucun message, aucun champ texte libre.*
- [ ] **11.2** 🤖 Données en base (`npm run db:studio`). → *Seulement des pseudos Lichess, des noms de groupes, des réglages et des tables de ronde. Ni prénom, ni email, ni partie, ni coup.*
- [ ] **11.3** 🤖 Aucun token en base ni dans le log du serveur. Chercher `lio_` dans la sortie de `npm run dev`. → *Rien.*
- [ ] **11.4** 🤖 F12 → Application → Cookies → `session`. → *HttpOnly coché. `document.cookie` dans la console ne le montre pas.*
- [ ] **11.5** Aucune aide moteur nulle part, ni pendant ni après la partie.
- [ ] **11.6** 🤖 Aucun classement visible par un élève : ni sur « Ma classe », ni sur une ronde, ni sur un tournoi.
- [ ] **11.7** Accessibilité rapide. → *Boutons d'au moins 44 px, statuts lisibles sans la couleur, navigation au clavier possible sur la revue.*

## 12. Plus tard (hors de cette session)

- Hébergement : Vercel `fra1` et Neon Frankfurt, pas encore déployé.
- Test sur une vraie tablette et un vrai téléphone, une fois déployé.
- Doc parents : préciser que le filtrage des défis ne marche que si l'appli est ouverte.

## 13. Écarts trouvés

| Cas | Ce qui s'est passé | Gravité (bloquant / gênant / détail) |
| --- | --- | --- |
| 10.6 | Objectif à 1 : « 1 parties entre copains » (et « 0 / 1 parties » côté maître). Corrigé le 19/12 (faux Lichess). | détail |
| | | |
