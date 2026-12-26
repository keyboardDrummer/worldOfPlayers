World of games is a computer game where many players interact in the same digital world at a time. While the game can be played with a small number of players, the game is designed so that larger numbers of players increase the depth of the gameplay. For small player counts, the game allows adding computer controlled players to be added.

World of games, as the name implies, is a world that consists of many smaller games. These games live inside the larger 3d world, without being given a fixed sized arena.

# Everything is multiplayer

A. The fun of games should come from interacting with other intelligent players. The challenge should not come from interacting with rule-based parts of the game.
B. The outcome of a game should not be predictable from the start. Multiple players should have a chance of winning.
C. The world may contain practice games. These let players try out the various mechanics of the world 

Not good:
- Violates A: A player fights a monster 1-on-1 and no other player can interact in this exchange.
- Violates A: The game contains a monster with a complicated set of rules that need to be learned to fight it.

Good:
- There's a valuable item somewhere on the map and the first player to grab it gets the reward. Unless we add more systems to this game, this might violate B since the closest or fastest player will grab the item. To pass B, we can:
  1. add some randomness to the game so that the outcome is not clear from the start. We let the item teleport every so often to a random but nearby location.
  2. require grabbing the item to require channeling, so to win a players needs to be ahead of other player by some distance. Players will need to kill each other to get enough channeling time to grab the item. 

# No persistent power leveing

Players can not permanently increase the strength of their character over time. Character can gain strength but all gains have upkeep, and players must maintain a certain score income to keep their strength. The highest strength characters can only be maintained by sustained teamwork form a large group.

Character can specialize though. How quickly specialization can be changed is not clear.

# No safeguards

Player are never protected from PvP by hardcoded rules in the game. There are no safety zones

# Dying is annoying

Death is annoying on purpose

# Types of games

Danger is a scale. It says what the rules of a game let you lose:

- **Safe**: nothing. You can fail to win, but you keep your life and everything you carry.
- **Risky**: your things. You can be robbed or disarmed, but the game does not involve killing.
- **Dangerous**: your life, and what you carry with it.

Together with how players relate to each other, this gives five types of games:

| Type | What it is | Examples |
| --- | --- | --- |
| Solo safe | You play for yourself, against the clock. Others can play alongside, but you do not need them | Flower hunt, pigeon shoot |
| Cooperative safe | Everyone in the game gains by playing well together | Keep-up. Herding: deer outrun anyone they notice, but three players around them can get close enough to kill them (alone it takes sneaking up while they have their backs to you), and everyone who helped is paid |
| Competitive safe | Players compete, and losing only costs you the win | Hidden crown in the start zone: one player hides with it and is paid while the others look for them; whoever finds them is the next to hide. Mushrooms: they come up where nobody is, and whoever finishes picking one first has it |
| Competitive risky | Players take things from each other | Pickpocketing. The hidden crown outside the start zone: whoever takes the crown off your head also takes what it paid you |
| Competitive dangerous | Players kill each other to win | Devil, angel and survival quests, duel |

The type only describes the game itself, never its surroundings. Because there are no safeguards, anyone can walk into any game. A solo safe game is not actually safe in a zone that also has competitive dangerous games: someone there has a reason to kill you while you play. This is also what makes a solo game fit "Everything is multiplayer".

## Beating another player makes no coins

Whatever a player gets for beating another player comes out of the loser's pocket, and is never more than they have. So every activity between players is zero sum, or negative sum: dying also costs a weapon, boots and time. Otherwise two friends could earn coins by killing each other without defending themselves.

- **A devil steals.** Each kill takes part of the victim's coins, twice what a pickpocket would take. That makes the rich worth hunting and leaves newcomers alone.
- **An angel, an avenger, a duelist and whoever hunts survivors** also take coins from the one they beat. A survivor loses at most what the survival paid them.
- **No revenge on a devil.** Killing is what the quest is about, and with revenge a devil had many of its victims after it. Revenge is for the other kills.
- **The law.** A revenge that the victim leaves is there for others to take, at a law totem where the victim came back: someone else can be the police. It pays the same, out of the killer's pocket.
- **Raids are not scheduled.** They come from devil totems that take a group: its members gain nothing by killing each other or wrecking each other's buildings, so they do it to others, together.
- New coins come only from games that are not about beating someone, and from staying alive in a survival. So the hunters live off the players of safe games: with too many hunters, there is little left to steal.

## Measuring the type of a game

How solo, cooperative or competitive a game is, can be measured. Take a group of average players, let a strong player join them, and compare what everybody earns per minute before and after:

- **own**: what the strong player earns.
- **gain**: how much more the others earn together because the strong player joined (0 if they earn less).
- **loss**: how much less the others earn together because the strong player joined (0 if they earn more).

Out of everything the strong player adds, **own + gain**:

- **cooperative = gain / (own + gain)**: the part that goes to others.
- **competitive = loss / (own + gain)**: the part that was taken from others.
- **solo = (own − loss) / (own + gain)**: the part that is neither.

The three always add up to 1, and the largest one gives the game its type. For the pure forms, with skill *s* for each player:

| Pure form | What player *i* earns | Solo | Cooperative | Competitive |
| --- | --- | --- | --- | --- |
| Solo: the total is the sum of everyone's skill | *sᵢ* | 1 | 0 | 0 |
| Cooperative: everyone earns the product (or the minimum) of all skills, and one player alone earns nothing | *s₁ × s₂ × … × sₙ* | 1/*n* | (*n* − 1)/*n* | 0 |
| Competitive: a fixed prize is divided by skill | *prize × sᵢ / (s₁ + … + sₙ)* | 0 | 0 | 1 |

The cooperative form is measured by adding the last player the team needs, so with a team of 2 it is 50% cooperative and with a team of 10 it is 90%. When competitive is above 1 (and solo below 0), the others lose more than the strong player earns.

Danger is measured separately. These numbers say how much the others lose, danger says what they lose: a chance to earn (safe), something they already had (risky) or their life (dangerous).

Measured with AI players, with one game of its kind on the map:

| Game | Joining 1 player: solo / cooperative / competitive | Joining 4 players | Joining 8 players |
| --- | --- | --- | --- |
| Flower hunt | 0.78 / 0 / 0.22 | 0.44 / 0 / 0.56 | 0.43 / 0 / 0.57 |
| Pigeon shoot | 0.74 / 0 / 0.26 | 0.85 / 0 / 0.15 | 0.43 / 0 / 0.57 |
| Keep-up | 0.49 / 0.51 / 0 | 0.51 / 0 / 0.49 | 0.58 / 0 / 0.42 |

(Averages of 24 games of 8 minutes. The pigeon shoot and the larger keep-up groups vary a lot between games, so those numbers are rough.)

What this tells us:

- The type of a game depends on how crowded it is. With few players a flower hunt is solo, and with many they race for the same flowers. For now we work with a fixed number of players per map, so map size and the density of games need no adjusting. More players would call for a bigger map, not for more flowers.
- Keep-up is only cooperative for the second player, who makes it possible at all. After that, players compete for the same balls. To keep it cooperative, a larger group should be able to earn more per player than a smaller one, for example by paying more when more different players touch the ball.

# Zones

The world has three zones, which go up in both competitiveness and danger: **start** (called Meadows in the game), **average** (called Midland) and **warzone** (called Frozen Hell). The start zone offers mostly safe games, a few risky ones and no dangerous ones: new players first learn the world without being drawn into games that cost them their life. AI players attack nobody there: when annoyed they use only their slingshot, which kills nobody. Nothing forbids stealing or dueling there, but no quest invites players to kill. All numbers below are starting points to be tuned by playtesting.

## What players do in each zone

Decided, as shares of the time players spend playing:

| | Start | Average | Warzone |
| --- | --- | --- | --- |
| Dangerous | 0% | 25% | 50% |
| Risky | 10% | 25% | 25% |
| Safe | 90% | 50% | 25% |

So dangerous : risky : safe is 1 : 1 : 2 in the average zone and 2 : 1 : 1 in the warzone. Ghosts and errands such as shopping are left out. It is time and not the number of games, because pickpocketing and duels have no place on the map to count. `node scripts/activity-share.mjs start` (or `average`, `warzone`) measures it; `balanceGuide.md` has the results.

A starting point for how that divides over the types of games (only the shares above are decided):

| Type | Start | Average | Warzone |
| --- | --- | --- | --- |
| Solo safe | 35% | 10% | 5% |
| Cooperative safe | 30% | 15% | 10% |
| Competitive safe | 25% | 25% | 10% |
| Competitive risky | 10% | 25% | 25% |
| Competitive dangerous | 0% | 25% | 50% |

## What games pay in each zone

More risk, more reward. Every game has a base pay, which is higher for riskier types of games. The zone multiplies that base pay. The baseline, ×1, is the start zone for safe games, and the average zone for risky and dangerous games. Players who steal or duel in the start zone get ×1 too.

| Type | Start | Average | Warzone |
| --- | --- | --- | --- |
| Solo safe | ×1 | ×1.5 | ×3 |
| Cooperative safe | ×1 | ×1.5 | ×2.5 |
| Competitive safe | ×1 | ×1.5 | ×2.5 |
| Competitive risky | ×1 | ×1 | ×2 |
| Competitive dangerous | ×1 | ×1 | ×2 |

- Multipliers only compare a game with the same game in another zone. A ×1 dangerous game still pays more than a ×1.5 safe game in the same zone, because its base pay is higher.
- Safe games get the highest multipliers, because the zone adds the most risk to them. A dangerous game is already dangerous by itself, and its base pay covers that.
- Solo safe games in the warzone have the highest multiplier of all: you play them without anyone to watch your back. They are rare and everyone knows they pay well, so expect company.

## For now: three separate servers

Until the world is large enough to hold all three zones, each zone is a server of its own: players choose one before they join. Each has its own land, games and look. The rest of this chapter is about the goal: one world in which the zones blend into each other.

## The mixed world

Next to the three servers there is a fourth choice: a mixed world with all three zones. Each zone is a square of 320 × 320 m, and the four squares lie side by side: the world is 1280 m east-west and 320 m north-south. Walking north or south you stay in the same zone, all the way round. From west to east they are average, start, average and warzone. The world wraps around, so walking east out of the warzone brings you into the first average strip again: both average strips lie between the start and the warzone, and every zone leads into the next one to the west and to the east.

Each strip is its zone, as if it were that zone's own server: its land, its games and totems with their counts, its neutral shacks, its storms and its pay. Games stay in their strip when they move on. A game pays what its zone pays where it happens: a kill where the victim falls, a crown where its wearer is. The rest of a zone goes by place too: whether bots attack (where the victim is), whether a crown's coins can be taken, whether villages raid each other, and how many shops bots build. A crown may be carried into another zone, but the next one comes up in its own. Players can pull a storm into another zone with kites; when they let go, the wind takes it back to its own. Within about 20 m of where two zones meet, the land, its colours and the sky shade from one zone into the other, so there is no line to see.

Each square is as big as a 320 × 320 m zone of its own (the start's own map is smaller, 260 × 260 m). At 40 players per zone that would make 160 players, but a game has at most 100, so a public mixed game is for 100.

## Creating zones without borders

There is no line where one zone ends and the next begins, and no rule that checks which zone you are in before allowing something. A zone is a place where the circumstances make a certain behavior worthwhile. The numbers above hold in the heart of each zone, and blend gradually in between.

The world wraps around and has no edge, so the zones are ordered by distance from the start: the warzone is the area furthest from it in every direction, and the average zone is everything in between.

Circumstances that create the zones:

| | Start | Average | Warzone |
| --- | --- | --- | --- |
| **Loot**: what is there to rob? | Players carry little, so attacking them pays almost nothing | Enough to be worth a robbery | Players carry a lot, so attacking pays |
| **Arrival**: who comes here? | New players appear here | Players passing through, or looking for more | Only those who chose the long walk |
| **Reasons to kill**: which totems are near? | None, no totem here asks you to fight | Angel totems, and a few devil and survival totems | Devil and survival totems |
| **Weapons**: how far is a shack? | Far | A walk away | Close |
| **Terrain**: can you see it coming? | Open meadows with long views and many ways out | Desert with scattered groves, and canyons to go around | Dense woods, ravines, and bridges that everyone must cross |
| **Coming back**: what does death cost? | Revival and judge totems are close, so victims return quickly, and for revenge | Some walking | Revival totems are far away, so death is very annoying |

Loot is the most important one. If games pay out something you have to carry back to the start to make it yours, high payouts by themselves make the warzone dangerous, and the way home becomes part of the risk. The roads between the zones then get their own robbers and escorts.

Players should be able to tell where they are by looking around: the land gets rougher and darker toward the warzone. A game shows its multiplier before you join.

Not good:
- Attacks do no damage in the start zone. This is a safeguard.
- A gate or a minimum score to enter the warzone. This is a hard border.
- A solo safe game in the warzone that others cannot reach. This is the high reward without the risk.

Good:
- A killer comes to the start zone. Nothing stops them, but their victims have nothing worth taking, can see them coming, and are soon back for revenge. Killing there is possible, just a waste of time.
- A solo safe game in the warzone stands on an open hill, visible from far away. The player needs to choose a quiet moment, hide well, or bring friends to keep watch.

Open questions:
- The start zone sells weapons, since hunting deer takes a bow or a blade. Is the distance to loot enough to keep that zone calm?
- Should the multiplier follow distance from the start, or the number of recent deaths and robberies nearby? The second corrects itself when a zone is calmer or wilder than intended, but friends could raise it by killing each other on purpose.

# Lifecycle

The intention is for players to have a persistent character in the world and for them to have an attachment to this character. This is at odds with the goal of not having persistent power leveling.

Vague Ideas:
- Games with matchmaking like Starcraft have the ELO of the account and the persistent thing
- Let the location of a character in the physical world be the thing they want to persist.
- Let the purely visual items a character has reflect the progression
- Allow characters to have a personal space where they can build, like a home/mansion/castle.
  - They can also invite other characters into that space.
  - Who decides the rules in that personal space, the game or the space owner?
- Allow upkeeped progression.
- Give players powers that enable more cooperation, instead of more individual power
- Only let items provide players with upgrades. Powerful items that last some duration (like a week) that are dropped on death.

