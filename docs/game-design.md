# World of Players: Game Design Doc

Last updated: 2026-12-08. The living version of this doc is a Claude Doc; this file is a snapshot.

## Vision and pillars

World of Players is a 3D sandbox MMO about player-built organization. The world is open and dangerous, power stays roughly flat, and the interesting play comes from people working together or preying on those who do.

1. **Organization is the content.** Players form something like companies, for example haulers, hunting crews and escort services. Other groups form predatory outfits (bandits, extortion rings, bounty hunters) that profit off the productive ones.
2. **Anyone can attack anyone.** There are no PvP safeguards. Every player can still defend themselves to some degree. *How* is open; options are in the Open design questions section.
3. **Low power scaling.** A veteran is not untouchable by a newcomer. Power that does exist has an upkeep, so it only pays off for players who actually use it.
4. **Prestige is the visible score.** It is shown on every player, ranked on a leaderboard, and spent on cosmetics and a personal sanctuary, never on combat power.
5. **Quests create the friction.** Transport, fetch, bounty and PvE quests put valuable things and people on the map where others can see and contest them.

## Core rules

The ground rules are open PvP, flat power and a death loop that rewards map knowledge.

### Open PvP

- Any player can attack any other player, anywhere outside their own sanctuary.
- There are no safe zones, flags or level brackets.

### Combat feel

Combat is grounded, physical and lethal, in the spirit of Kingdom Come: Deliverance. Player skill, positioning and gear decide fights far more than stats. Combined with the costly-wounds rule, every fight is a real risk.

- **Directional melee.** Attacks and blocks come from several directions (for example left, right, overhead, thrust). Reading your opponent and blocking the right side is the core skill.
- **Timing over stats.** A well-timed block or counter beats a stronger opponent. A skilled newcomer can beat a careless veteran.
- **Stamina drives everything.** Swinging, blocking and running all drain stamina. An exhausted fighter drops their guard and is easy to wound.
- **Weapons and armor in layers.** Padded, chain and plate layers protect differently. Blades do poorly against heavy armor, blunt and piercing weapons do better, so choosing gear for the fight matters.
- **Few hits to go down.** Time to kill is short once your guard breaks. Bleeding and lasting wounds continue after the fight.
- **Numbers are deadly.** Fighting two at once is very hard, so groups and ambushes matter, and lone players are wise to avoid fights.
- **Ranged is slow and deliberate.** Bows, crossbows and guns all reward aim and patience, not fire rate. Guns are heavy, slow to reload and loud, so a shot reveals the shooter.

Skills such as Melee attack, Blocking and Dodging should make these actions easier (wider timing windows, less stamina use), not add raw damage, so the low-power-scaling rule holds.

**Setting (decided):** guns, vehicles and explosives are in, alongside melee. Combat stays grounded by making them slow, costly to craft and risky to use, rather than by leaving them out.

### Power

- No regular level-based power scaling.
- Players can still grow stronger, but every bit of extra power has an upkeep paid in Energy. Details are in Open design questions.

### Specialization

- Each player has a limited pool of specialization points to spend across skills.
- Nobody can be good at everything, so groups need several specialists. At the top of PvE, specialists synergize in non-linear ways (the team is worth more than the sum of its members).
- *Open:* can points be respecced, and at what cost?

### Death and the ghost walk

1. A killed player becomes a ghost at the spot where they died.
2. The ghost walks to one of many spawn points spread over the map.
3. The ghost picks a spawn point they judge safe and respawns there.

This turns death into a scouting decision: a camped spawn point is a bad choice, and reading the map is a skill. *Open:* can living players see ghosts, and what happens to carried items (especially transport cargo) on death?

## Skills

Skills are where specialization points go. The list is deliberately long so no player can cover more than a small slice of it, which pushes them into groups. Skills marked (R) come from Remy's list; the rest are proposals.

### Movement

| Skill | What it does |
| --- | --- |
| Running (R) | Top speed and sprint duration |
| Climbing (R) | Scale walls, cliffs and buildings; climb speed |
| Jumping and landing (R) | Jump height and distance; survive longer falls without damage |
| Swimming | Swim speed, breath time, carrying items through water |
| Endurance | Stamina pool and regeneration for all physical actions |
| Driving | Handling and speed of vehicles; needed for heavy vehicles |
| Gliding | Glide from heights with a crafted glider |
| Hauling | Carry heavier or more cargo without slowing down. Core skill for transport quests |

### Stealth and awareness

| Skill | What it does |
| --- | --- |
| Sneaking (R) | Move quietly; fewer footprints and less noise |
| Hiding (R) | Become hard to see while still, in bushes, shadows or crowds |
| Sight (R) | View distance and spotting hidden players or items |
| Hearing | Hear footsteps, fights and vehicles from further away, with direction |
| Sixth sense: quests (R) | Sense where quest items and destinations are |
| Sixth sense: players (R) | Sense nearby players through walls; higher ranks show their Prestige or Infamy |
| Sixth sense: danger | A warning when someone is aiming at you or tracking you |
| Sixth sense: monsters | Sense nearby monsters and their strength |
| Tracking | See footprints and trails; follow a bounty target |
| Disguise | Hide your name and Prestige from other players for a while |
| Decoys | Create fake cargo or false trails to mislead bandits and hunters |

### Combat

| Skill | What it does |
| --- | --- |
| Melee attack (R) | Damage and speed with close-range weapons |
| Ranged attack (R) | Accuracy, range and reload with bows and guns |
| Blocking | Parry or block incoming melee and reduce ranged damage |
| Dodging | Evade attacks; shorter recovery after rolling |
| Throwing | Throw explosives, nets, smoke and knives further and more accurately |
| Ambush | Bonus damage on the first hit against an unaware target |
| Mounted and vehicle combat | Fight effectively while driving or riding |
| Siege | Operate heavy weapons that break buildings and vehicles |

### Survival and support

| Skill | What it does |
| --- | --- |
| Health (R) | Maximum health |
| Healing (R) | Heal yourself and others; speed and amount |
| Toughness | Resist poison, fire, falls and stuns |
| Field medicine | Craft bandages and potions from gathered herbs |
| Foraging | Find food, herbs and crafting materials in the wild |
| Beast handling | Tame animals as pack animals, mounts or guards |

### Crafting and building

| Skill | What it does |
| --- | --- |
| Crafting vehicles (R) | Build carts, wagons, boats and later engines |
| Crafting buildings (R) | Build shelters, outposts, storage and towers |
| Crafting weapons (R) | Make melee and ranged weapons |
| Crafting explosives (R) | Make bombs, mines and breaching charges |
| Trapmaking (R) | Make and hide traps; spot and disarm others' traps |
| Armorsmithing | Make armor and shields |
| Fortification | Walls, gates and barricades that slow attackers |
| Repair | Fix vehicles, buildings and gear in the field |
| Demolition | Take apart enemy buildings, vehicles and traps quickly |
| Lockmaking and lockpicking | Secure containers and vehicles, or break into them |

### Social and organization

| Skill | What it does |
| --- | --- |
| Leadership | Small bonuses to nearby group members; larger group size |
| Signaling | Flares, smoke signals and map marks visible to your group from far away |
| Bartering | Better rates when trading items or Prestige with the game's vendors |
| Contracts | Post bounties and transport jobs, and take a share of their reward |

### Ghost skills

These work while you are a ghost after death, so they fit the ghost walk.

| Skill | What it does |
| --- | --- |
| Ghost speed | Ghosts move faster to a spawn point |
| Spawn sense | See which players are near each spawn point before choosing |
| Ghost scouting | Ghosts see further and can mark enemies for living allies |

### How skills fit limited points

- **Budget:** for example 40 points per player, with each skill ranked 0 to 10 and later ranks costing more (rank 1 costs 1 point, rank 10 costs 4). A player can max about 3 skills, or spread thin over 10 or more.
- **Starting build:** the total number of points is fixed and never grows (decided). New players start with their points already placed in evasion skills: Running, Hiding and Sneaking. Learning any other skill takes points away from these, so a new player who becomes a fighter or crafter gives up their escape ability. There are no free ranks on top of the budget.
- **Narrow skills on purpose:** splitting sixth sense, crafting and movement into separate skills means no player can be a full self-sufficient army.
- **Synergies:** some skill pairs should combine for more than either alone, for example Trapmaking + Hiding (hidden traps), Tracking + Sixth sense: players (bounty hunters), Hauling + Driving (large convoys), Signaling + Leadership (coordinated raids).
- **Power upkeep link:** specialization points could be the base layer, with upkeep-funded power tiers on top. *The point budget is fixed for life; extra power comes only from upkeep-funded tiers.*

## Prestige

Prestige is the one number every player chases. It is always visible and it buys status, never combat power.

| Aspect | Rule | Status |
| --- | --- | --- |
| Visibility | Shown clearly on every player | Decided |
| Leaderboard | Global ranking by Prestige | Decided |
| Earning | Quest rewards (transport, PvP, PvE fetch) and farming PvE monsters | Decided |
| Earning from sports | Every participant gains Prestige based on time played (see Sports) | Proposed |
| Gifting | Any player can give Prestige to any other player | Decided |
| Spending | Cosmetic items that do not change gameplay | Decided |
| Sanctuary | Each player may own a private area, furnished with Prestige items | Leaning yes |
| Upkeep | Not used for upkeep; that is paid in Energy | Decided |
| Lifetime vs. current | Does the leaderboard rank Prestige held now, or total ever earned? | Open |

Gifting is what makes organizations work: a company can pool Prestige, pay its members, and pay protection money. It also means Prestige can be extorted, which is intended.

## Sports (R)

A sport is an activity where players compete but cannot kill each other. Being killed means the ghost walk and a respawn elsewhere, so in a sport that cannot happen. Sports give players a way to show skill and earn Prestige without the risk of the open world.

### Candidate sports

| Sport | How it plays | Skills it uses | Source |
| --- | --- | --- | --- |
| Competitive archery | Players shoot at targets, scored on accuracy and distance, possibly with moving targets | Ranged attack, Sight | Remy |
| Competitive sword slicing | Players cut dummies or objects thrown at them, scored on clean cuts and timing | Melee attack, Blocking (timing) | Remy |
| Soccer | Two teams kick a physical ball into the other team's goal | Running, Jumping and landing, Endurance | Remy |

Each sport reuses skills that already exist, so it rewards the same specialization players chose for the open world, and it fits the directional, timing-based combat feel.

### Core mechanic: everyone gains Prestige (R)

Every participant gets a net gain of Prestige, and the amount depends on how much time they played. Losing still pays, so players are not afraid to join a match against stronger opponents.

### Outsiders can attack (decided)

"Cannot kill each other" applies only between the players in a match. Outsiders can still attack players and spectators during a match, because the world has no safe zones. A match in progress is a target like any other gathering.

### Open questions

| Open point | Options |
| --- | --- |
| Winner and loser split | A. Everyone gets the same Prestige per minute. B. Winners get a larger share and losers a smaller one, so time still pays but winning matters. C. A base rate for time played plus a bonus for winning. |
| Farming by idling or collusion | If Prestige depends only on time, two friends can sit idle in a match. A. Count only active time, such as touching the ball or taking shots. B. Cap sports Prestige per day. C. Require a minimum score or activity level for the match to pay out. D. Diminishing returns when the same players meet repeatedly. |
| Skill gaps | A strong player beating a weak one could earn less than a close match does. A. Scale the reward by how close the match was. B. Use a hidden skill rating and pay more for beating a stronger opponent. C. No adjustment; the time-played rule already rewards both sides. |
| Where sports take place | A. Fixed arenas or fields in towns. B. Players build their own fields with Crafting buildings. C. Anywhere, with a portable kit such as a ball or targets. |
| How a match is set up | A. Players challenge each other directly. B. A queue or noticeboard at the field. C. Scheduled tournaments with a larger prize. |

**Recommendation:** a base rate for active time plus a winner bonus (C for the split, A for farming), with a daily cap as a backstop (B). Hold matches in fixed fields in towns at first.

## Quests

Every quest puts something worth taking onto the map. That gives productive players a job and predatory players a target.

| Quest type | Goal | Who it invites | Source |
| --- | --- | --- | --- |
| Transport | An item spawns at point A; carry it to point B. Prestige goes to whoever delivers it. | Haulers, escorts, and bandits who steal cargo | Remy |
| Fetch (PvE) | Find a specific item somewhere in the world and bring it back | Explorers, scouts | Remy |
| Bounty | Find and kill one named player | Hunters, trackers; the target's friends as bodyguards | Remy |
| Kill X | Kill any X other players | Raiders; creates general danger on the roads | Remy |
| Monster hunt | Farm or defeat PvE monsters for Prestige | PvE specialists, from solo up to elite teams | Remy |

### Transport quest details

- Because Prestige goes to the *delivering* player, a thief who grabs the cargo and delivers it gets the reward. This is the core hook for bandit groups.
- *Open:* is the cargo visible (glowing, on the map) or hidden? Visible cargo favors bandits; hidden cargo favors haulers.
- *Open:* does cargo drop on death? Recommended yes, so it can be stolen.
- *Open:* does reward scale with distance and route danger?

### Bounty quest details

- *Open:* who posts bounties, the game or players? Player-posted bounties (paid in Prestige) would give victims a way to strike back at griefers.
- *Open:* how does a hunter find the target? Options include a periodic map ping, tracking clues, or no help at all.

### Survival quest (stay alive) (R)

A player gets the quest to stay alive for a set time, for example 2 hours. Taking it makes them a target: other players can earn Prestige by killing them before the timer ends.

- It pairs naturally with the evasion skills (Running, Hiding, Sneaking), so even weak players can win it.
- It creates work for organizations: bodyguards protecting the runner, and hunting parties chasing them.
- *Open:* how do hunters find the target? Options include a periodic map ping, a visible marker on the player, or only Tracking and Sixth sense skills.
- *Open:* is the quest chosen by the player, or assigned at random?
- *Open:* does the reward grow the longer they survive?

## Sport games

Sport games are short, self-contained games played in dedicated arenas for Prestige. They give players something to do between quests and give each skill a showcase. They also stay true to open PvP: anyone can walk in and interfere. They are the simpler sibling of the open-world sport quests under Quests: a fixed arena is easier to build and balance, so arena games can ship first and the open-world versions follow.

### Arena rules

- **One game per arena.** Each sport game has its own dedicated area in the world (an orchard, a shooting range, a race course). Only one game can run in an arena at a time.
- **Claiming an arena.** A player or group starts a game at the arena's marker. It is then claimed until the game ends or times out.
- **Arenas stay open.** Other players can still enter while a game runs. They can steal targets, block the course, set traps, or attack the players. This is allowed and expected.
- **Rewards.** Finishing a game well pays Prestige to the players who started it. Interferers earn nothing from the game itself, unless the game says otherwise (for example, a stolen flower).
- *Open:* should interferers be able to *gain* from it (stealing the reward), or only spoil it?
- *Open:* is there a waiting queue, or does the next player just grab the arena when it is free?

### Prioritized list

Priority is a mix of how simple the game is to build and how well it shows off the core ideas (skills, evasion, interference). The first three make a good first set.

| Priority | Game | How it plays | Main skills | How others can mess with it |
| --- | --- | --- | --- | --- |
| 1 | Flower hunt (R) | Flowers are hidden around an orchard or meadow. Pick as many as you can before the timer runs out. | Sight, Sixth sense: quests, Running | Pick the flowers first, trample them, chase the picker off |
| 2 | Pigeon shoot (R) | Pigeons sit on tree branches and fly off when startled. Hit as many as you can in a set time with a catapult (a slingshot), whose stones cannot hurt players. Needs a much larger area than a flower hunt, because you shoot from a distance. | Ranged attack, Sneaking, Sight | Make noise to scare the pigeons off, shoot them first, shoot at the shooter |
| 3 | Checkpoint race | Run a marked course through checkpoints against the clock. | Running, Climbing, Jumping and landing, Endurance | Block paths, knock runners off ledges, place traps |
| 4 | Hide and seek | One player hides in the arena; the others have a set time to find them. | Hiding, Sneaking, Sight, Hearing | Give away the hider's spot, or hunt the seekers |
| 5 | Climbing tower | Reach the top of a tall tower or cliff the fastest. | Climbing, Endurance | Shoot climbers, cut ropes, drop things from above |
| 6 | Catch the runaway | Catch a fast animal (for example a pig or a goat) loose in a pen. | Running, Beast handling, Dodging | Scare the animal, grab it first, trip the catcher |
| 7 | Egg relay | Carry a fragile item through an obstacle course without breaking it. Practice for transport quests. | Hauling, Jumping and landing, Running | Bump the carrier, throw things at the egg |
| 8 | Target throwing | Throw knives, axes or bombs at moving targets. | Throwing, Sight | Move or destroy targets, shoot the thrower |
| 9 | Cart race | Race carts or vehicles on a dirt track. Needs vehicles to be built first. | Driving, Repair | Damage carts, block the track, place explosives |
| 10 | Treasure dig | Clues point to buried chests in a field. Dig up as many as you can before time runs out; wrong spots waste time. | Sixth sense: quests, Foraging, Endurance | Follow the digger and dig first, fill holes back in, plant fake chests |

### Keep-up (R)

A ball has to be kept in the air. When it comes down on a player it bounces off in the direction that player
faces, too far for them to catch it again, so nobody can score alone. Every catch pays the passer and the
catcher the same Prestige. Catches in a row multiply the pay, capped at ×3 (decided) so long rallies by good
players do not get too powerful. Anyone but the last toucher may catch, so passers-by can join a rally, and
predators can break one up. You touch a ball only by jumping into it, one ball per jump (decided), so a jump
also wins a ball from someone next to you. The post holds a reserve of balls and hands them out one at a time
with a short delay, so a crowd plays with several balls at once while two players struggle with more than one
or two (decided). A dropped ball is gone; when the reserve is used up, the post moves elsewhere (decided). Bots
never wait for a human to play, and with more than two they compete for balls. Main skills: Running, Sight
(judging where it lands). Prototyped next to Flower hunt.

### Open questions

- *Open:* do sport games pay enough Prestige to matter, or are they mostly for fun and practice?
- *Open:* can players build their own arenas with Crafting buildings, or are arenas fixed in the world?

## Organizations

The game succeeds when players build lasting groups with roles, payroll and rivals. The systems above should each feed one of these group types.

| Group type | What they do | Main income |
| --- | --- | --- |
| Hauling company | Runs transport quests at scale, plans routes | Delivery Prestige |
| Escort or security firm | Guards haulers for a fee | Prestige gifted by clients |
| PvE strike team | Mixed specialists hunting top-tier monsters | High-tier monster Prestige, minus upkeep |
| Bandit crew | Ambushes cargo and delivers it themselves | Stolen delivery Prestige |
| Protection racket | Charges haulers to pass safely | Extorted Prestige |
| Bounty guild | Takes bounty and Kill X contracts | Bounty rewards |

### Tools organizations likely need

- Shared Prestige pool and payouts (built on gifting).
- Member roster and ranks.
- Group chat and map markers.
- *Open:* formal in-game guilds with their own leaderboard, or purely player-run arrangements?

## Open design questions: options

Each question below lists concrete options and a recommendation. None of these are decided; the recommendations are proposals for Remy to accept, change or reject.

### 1. How players defend themselves against griefing

The goal is to make griefing *unprofitable and tiring* without adding safe zones or flags.

**Decided principle: wounds are costly, like in nature.** A small animal can fend off a big one because even a strong predator cannot afford to get hurt. In this game, any damage is really annoying, so attacking anyone is a risk even for the strongest player. Proposed mechanics to make that true:

- **Wounds linger.** Damage does not regenerate on its own. It needs the Healing skill, bandages, rest at a camp, or time in your sanctuary.
- **Wounds hamper you.** A leg wound slows Running and Climbing, an arm wound weakens attacks, a head wound blurs Sight. Each wound sticks until treated.
- **Every hit lands.** Even a weak player with a knife always deals some wound. Armor reduces damage but never cancels it.
- **Wounds are visible.** Other players can see that you are hurt, so a wounded attacker becomes easy prey for third parties.
- **Healing costs.** Treating wounds takes time, materials or Energy, so a pointless fight sets the winner back too.

The result: a griefer who wins a fight still walks away limping, slower and exposed. Attacking only pays when there is a real prize, such as cargo or a bounty.

**Weak players defend by evading, not fighting.** Speed and hiding are the main defense for anyone who is not a fighter, and new players start with their points in them (see Skills: starting build). A fighter who chases a fast runner tires, and one who searches for a hidden player wastes time while exposed. Combined with costly wounds, hunting a weak player is rarely worth it.

| Option | How it works | Fits "no safeguards"? |
| --- | --- | --- |
| A. Everyone has an escape kit | Every player, regardless of specialization, has a sprint, a smoke screen and a short blink on cooldown. Time to kill is long enough that a careful player can usually get away. | Yes |
| B. Cheap death | Getting killed costs only the ghost walk. You never lose Prestige or gear, only carried cargo. Griefers take time from victims, not progress. | Yes |
| C. Victim bounties | After being killed, the victim can post a Prestige bounty on the killer. Repeat griefers become targets for bounty guilds. | Yes |
| D. Visible infamy | Kills of players who were not carrying cargo or on a bounty raise a visible Infamy score. High Infamy shows your location on the map at intervals. | Mostly; it adds a consequence, not a block |
| E. Diminishing returns | Killing the same player again within a set time gives no quest credit and no loot. | Yes |
| F. Defensive specialization | Some specialization points can go into defense: traps, detection, shields, counter-attacks. A dedicated defender beats a dedicated attacker of equal skill. | Yes |

**Recommendation:** costly wounds (the principle above) as the foundation, with A + B + C on top. D (Infamy) is set aside for now; revisit it only if playtests show costly wounds are not enough.

### 2. Long-term goals beyond Prestige

Prestige alone risks becoming a number that only the top 100 care about. These goals give different player types something to chase.

| Option | For whom | What it adds |
| --- | --- | --- |
| A. Seasonal leaderboards | Competitive players | Rankings reset every season (for example 3 months). Past winners keep a permanent title and cosmetic. |
| B. Organization rankings | Groups | A leaderboard of total Prestige earned by an organization, so company-building has its own scoreboard. |
| C. Infamy track | Predators | A separate score for bandits and hunters, with its own leaderboard and cosmetics. Being a famous villain is a goal. |
| D. Sanctuary showcase | Builders, collectors | Sanctuaries can be visited by invitation and rated. Rare trophies from hard feats can only be displayed there. |
| E. Feat trophies | Achievers | Unique cosmetics for specific feats, such as delivering cargo across the whole map or killing a top-tier boss. Cannot be bought with Prestige. |
| F. Territory or routes | Organizations | Groups claim outposts or trade routes and earn a cut of quests there. Rejected (decided): the world stays unclaimed. |

**Recommendation:** A, B, C and D. They keep the "no power" rule and reward both productive and predatory groups. F is rejected: no group can claim territory or routes, so the world stays unclaimed.

### 3. How power upkeep works

Decided: power upkeep is paid in a separate resource called **Energy**, not in Prestige. Holding a power tier above base burns Energy over time; when Energy runs out, you drop a tier. Prestige stays a pure score. What is still open is how Energy is earned and how it drains.

| Open point | Options |
| --- | --- |
| How Energy is earned | A. Drops from PvE monsters, more from stronger ones. B. Harvested from nodes in the world, so it can be hauled and stolen like cargo. C. Earned alongside Prestige from any quest. |
| What drains it | A. Per hour played above base tier. B. Per fight or per ability used, so idle power is cheap. C. Both. |
| Can Energy be traded? | A. Yes, freely, making it an economy good that companies sell to fighters. B. No, personal only. |
| Loss on death | A. Carried Energy drops and can be looted. B. Part is lost. C. Nothing is lost. |
| Offline | Upkeep pauses while logged out or in your sanctuary, so breaks are free. |

**Recommendation:** Energy harvested from world nodes and dropped by monsters (B + A), tradable, drained per hour above base tier, and dropped on death. That makes Energy something haulers carry, bandits steal and PvE teams need, which feeds the organization game.

### 4. How PvE fits in

Remy's notes conclude that PvE monsters are needed. These options make PvE feed the social game rather than sit beside it.

| Option | How it works |
| --- | --- |
| A. Trophies are cargo | Killing a strong monster drops a trophy that must be carried to a town to cash in Prestige. PvE loot becomes a transport quest, and bandits can intercept it. |
| B. Tiered danger zones | Weak monsters near towns, strong ones in remote areas. The best rewards are far from safety. |
| C. Monsters on routes | Monsters roam trade routes, so haulers need escorts for PvE as well as PvP. |
| D. Synergy bosses | Top bosses have mechanics that need several specialists acting together, for example a shield one class must break while another marks a weak point that multiplies damage. A team of 4 specialists can beat what 8 generalists cannot. |
| E. Monsters as weapons | Players can lure monsters onto rivals. Adds chaos and counterplay. |

**Recommendation:** A, B and D as the core. A is the most important: it turns every successful PvE hunt into a transport run and a target for predators.

## Open questions for Remy

These are the calls that change the vision and need Remy's decision. Smaller open points are marked *Open* in the sections above.

- [ ] How severe should lingering wounds be, and how long should they take to heal?
- [ ] Does carried cargo drop on death so it can be stolen?
- [ ] How is Energy earned, and can it be traded?
- [ ] Can players post bounties on each other, or only the game?
- [ ] Is the sanctuary a must-have feature for launch?
- [ ] Can specialization points be reassigned, and at what cost?
- [ ] In sports, how is Prestige split between winners and losers, and how is idle farming prevented?
