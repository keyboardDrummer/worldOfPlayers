# Flowers & Felonies: How the AIs work

Last updated: 2026-12-24. The living version of this doc is the "How the AIs work" tab of the game design Claude Doc; this file is a snapshot. It describes the bots in `game/src/sim/ai.ts` and `game/src/sim/roster.ts`.

## At a glance

The AI players (bots) in the prototype play by exactly the same rules as a human: same speeds, stamina, skills and keys. They only press the buttons a keyboard could press, and they only know what their own eyes, ears and Sixth sense tell them. Nothing in the world is scripted for them. This page describes their behaviour as of the prototype on main (December 2026), so you can understand a game without playing it.

- **Same body.** Each bot has a skill build (Sight, Sixth sense, Running) from the same 12-point budget as the human. A bot with poor Sight really does miss hidden flowers.
- **Limited knowledge.** A bot knows a flower only once it sees or senses it, and a totem only once it has seen it or found it with the finding spell. It knows other players only from sight and sound.
- **Hearing.** Bots hear noise within a range: a sword swing or startled pigeons from 25 m, a shot 20 m, trampling 12 m, picking a flower 8 m. A noise tells them where someone was, even someone sneaking.
- **Memory.** A bot remembers where it last saw or heard each player for 25 seconds, then forgets.
- **Thinking rate.** A bot looks around and reconsiders about 5 times a second. It steers every frame. Thinking is spread out, so 100 bots never all plan in the same frame.
- **Imperfect.** Bots misjudge where a ball lands, aim with a small random error, and get one dice roll per incoming attack to raise a shield in time.

One director runs every bot. Twice a second it counts how many players are at or heading for each place, and a bot that picks a new place is counted at once, so bots choosing at the same moment do not all flock to one spot. A game is full at 8 players for a hidden crown, 6 for a keep-up field and 5 for a pigeon shoot: a bot not already in it looks for something else. Before that, each player over five at a keep-up field counts as 25 m of extra walking.

## Choosing what to do

What a bot holds decides most of its behaviour. Only an empty-handed bot weighs its options, and it picks the cheapest one.

A bot checks these in order and does the first that applies (about 5 times a second; a bot holding a shield also blocks attacks, whatever else it does):

1. **Is it a ghost?** Maybe shops at a market on the way, then heads to a revival totem.
2. **Holding a sword or bow?** Devil: chases the best victim, or searches where it lost them.
3. **Holding a shield?** Angel: walks into the nearest armed player behind its shield.
4. **Sees a devil within 22 m?** Hider: rolls its caution once, then may sneak into a bush.
5. **At a pigeon shoot it went for, with only the slingshot?** Pigeon shooter: picks a pigeon, finds a clear shot, aims ahead of it (team players in volleys).
6. **Otherwise: choose the cheapest goal** of flower hunt, pigeon shoot, keep-up field, or devil or angel totem.
   - cost = (distance + 5 m) ÷ how much its personality likes it
   - × more for every player already there or on the way (for flowers only from the sixth player on, see below)
   - × a random whim between 0.55 and 1.8

   It keeps the chosen goal until that is done or gone, for at most 60 s.

The cost makes a bot go for what earns coins closest by. Its personality makes favourite activities count as closer (see Personality). Each other player at or heading for a place makes it costlier, so bots spread out: +30% each at a shoot, +100% each at a totem, because only one player gets a totem's quest. The random whim also keeps them from all flocking to the same place. A few adjustments apply on top:

- Flowers count from where it last saw them, or someone picking them. Without such a clue, going to look for them counts as a 55 m walk. Every player over four (itself included) that it sees there adds 25 m, and in a bloom that crowded it looks every 10 s whether something else is better. A bloom has no end, so a bot gets its fill: every second of picking adds 0.7 m (up to 80 m), which wears off while it does something else.
- A flock with 3 or fewer pigeons left costs double.
- An empty keep-up field costs triple, because the game needs company.
- An angel totem is less attractive while nobody is armed.
- The bot's current goal gets a discount (0.4 to 0.8), so it does not switch on a whim.
- Before choosing, a bot that knows no totem it would like may cast the finding spell, then chooses again once the spell shows the way.

## Personality

Every bot has a personality on two axes, each a number from 0 to 1:

- **Aggression**, from peaceful to aggressive: how much it likes fighting and taking. It drives devil quests, duels, revenge, gangs, buying weapons (and which), and stunning people with the slingshot in a fight. Peaceful bots hide from devils more.
- **Teamwork**, from soloist to team player: how much it likes playing with others, and for them. It drives keep-up, survivals, gangs, angel quests, pigeon volleys (team players shoot together at a flock, and like company there), and building shacks (a team player builds with fewer coins in hand). Soloists prefer flowers and race for a mushroom they see more often.

The corners of the two axes are the four types of bots:

| | Soloist | Team player |
| --- | --- | --- |
| **Aggressive** | **Lone wolf**: devil quests, duels, buys a spear, great axe, crossbow, or sword and shield | **Pack hunter**: angel quests, gangs, revenge, buys a longbow, shield, or sword and shield |
| **Peaceful** | **Hermit**: flowers, mushrooms, sneaking, hides from devils, rarely buys a weapon | **Socialite**: herding deer in a team, keep-up, survivals, builds shacks, mostly stays with the slingshot |

Every bot sits near a corner, at most 0.15 away on each axis, always at the same spot. All its behaviours are blends of the values at the ends, so a bot halfway would act halfway. A type forbids nothing: it makes some activities count as closer than they are. The numbers below divide the distance, so 3.2 means a devil totem 32 m away feels like 10 m to a lone wolf.

| Counts as closer | Lone wolf | Pack hunter | Hermit | Socialite |
| --- | --- | --- | --- | --- |
| Flower hunt | 1 | 1 | 1.5 | 1.1 |
| Pigeon shoot | 1.2 | 1.2 | 1.1 | 1.1 |
| Hidden crown | 0.35 | 0.3 | 0.35 | 0.25 |
| Keep-up | 0.55 | 1.1 | 0.55 | 1.1 |
| Devil totem | 3.2 | 2 | 1.2 | 1.2 |
| Angel totem | 0.8 | 1.8 | 0.8 | 1.2 |
| Survival totem | 0.6 | 1.2 | 0.6 | 1.2 |

| Chance that it... | Lone wolf | Pack hunter | Hermit | Socialite |
| --- | --- | --- | --- | --- |
| hides from a devil it spots | 30% | 30% | 70% | 70% |
| joins a survival being gathered | 45% | 80% | 45% | 80% |
| joins a gang against survivors | 45% | 70% | 10% | 30% |
| takes revenge when killed (never on a devil) | 85% | 85% | 40% | 40% |
| buys a weapon when it has only the slingshot (per life) | 90% | 90% | 35% | 35% |
| buys a better weapon (per life) | 60% | 60% | 15% | 15% |
| races for a mushroom it sees | 30% | 10% | 30% | 10% |
| uses its slingshot in a fight (per opponent) | 100% | 100% | 50% | 50% |

Bots build until there are enough buildings, but are slow to replace a lost one. A bot builds a shack (a market, cobbler, smithy or bowyer) when all of this holds:

- There are too few. Enough for 40 players is one market, three cobblers, two smithies and two bowyers (the zones have more: up to four of each and two markets). Shacks built by humans count too.
- A shack lost in the last 3 minutes still counts as standing. An average player earns a shack in about that time, so humans slowly take over by filling a gap before a bot does.
- None of that kind built by a player stands within 60 m.
- The bot has 1.7 (soloist) to 1.1 (team player) times the cost in coins.

It builds where it happens to be. Bots build no vehicle shops or teleporters: they do not ride bikes or zeppelins or use teleporters. They walk along a road when that is quicker.

**In all three zones bots build villages instead** (`game/src/sim/keepers.ts`); what is above goes only for playtests. A bot without a shop looks at places near the games and at the villages there are, and picks the shop and place that would earn the most: many players closer to it than to another shop of the kind, and preferably next to other shops. It walks there and builds around a square, with the front to the middle. A bot that has a shop only builds more in the same village. Shops of a kind stay 95 m apart; a bot on its way gives up when someone was first close by. Once a village has two shops, whoever has one there and coins to spare (600) founds a town: it puts a town square in the middle, with a name from a list, and lays up to two roads from there to games close by. (Within 50 m of another town square it puts down a waypoint instead, and the village has no name.) New villages start at least 50 m from any town square, or around one that has lost its shops. As long as it has a shop, it keeps up the waypoints it built and the one on its square: with less than 3 minutes of upkeep left, it walks there and pays 30 coins (10 minutes). The three minutes in which a lost shop's place stays open hold here too.

**Raids in Frozen Hell** (`game/src/sim/rules/packs.ts`, and `raids.ts` for bots). Nothing schedules a raid. They come from devil totems, which take a group there: who gets coins together for killing and wrecking goes where the people and the buildings are.

- **They wait for each other.** Whoever presses E at a devil totem sets out at once, with all who stand there. A bot that likes devil quests goes to one it knows, with a weapon that kills, and waits there for up to 20 seconds, or until there are 4. Then it presses, alone if need be.
- **They join.** A bot that sees others wait (from three times as far as a totem without them) rolls once whether to go there: from 15% (hermits) to 95% (pack hunters). Only if none of them is of another village, and with a weapon, or 100 coins to buy one on the way.
- **They go together** to the buildings that are the most worth the walk: another village, or a shop by itself when that is much closer. Not to their own village, or where a member has a building. Whoever is ahead waits. On the way they only fight who comes within 15 m.
- **They wreck.** There, a devil brings down the nearest building, unless a victim is within 10 m. When nothing is left, the pack moves on to the next place.
- **The village defends itself.** An armed bot without a quest goes for a devil it sees within 40 m that is within 45 m of its village: 50% of the peaceful and all of the aggressive ones. They give up after 15 seconds without a fresh look.
- **In a melee** a bot with a friend in the way walks around the enemy until it can strike.

**Prices.** Every two and a half minutes, between two games, a bot passes by its shops and sets the prices to what would earn the most from the players around, given what other shops ask: at most 10% up or down at a time (a new shop: anything). As customers, bots count a dearer shop as further away: 1 coin is 2 meters. The 8 coins a minute of upkeep for each of their shops go from their pocket by themselves; bots do not think about them, also not when they decide whether to build.

On top of its type, a bot has three traits:

- **Reflex** (0.5 to 0.85, default 0.7): the chance to raise a shield in time, against a swing or a shot. Quick reflexes also mean a keep-up jump with a little more time to spare.
- **Careless** (about 15% of bots): sprints close to flowers and tramples some, guesses keep-up landings worse, and passes less accurately.
- **Caution**: its own chance to hide when it spots someone armed, instead of the one its aggression gives. No bot has one set for now.

The first six bots are hand-made characters. The rest are generated, cycling hermit, pack hunter, lone wolf, socialite, with a skill build that leans toward what the type needs: hermits and socialites toward Sight and Sixth sense, lone wolves and pack hunters toward Running.

| Bot | Type | Sight | Sixth sense | Running | Character |
| --- | --- | --- | --- | --- | --- |
| Bram | Pack hunter | 5 | 2 | 5 | Steady all-rounder, reflex 0.75 |
| Ilse | Lone wolf | 2 | 2 | 8 | Very fast |
| Joost | Socialite | 3 | 7 | 2 | Sixth-sense specialist, reflex 0.85 |
| Noor | Hermit | 7 | 3 | 2 | Sharp eyes, slow legs |
| Fenna | Socialite | 5 | 5 | 2 | Careful searcher |
| Tijs | Lone wolf | 3 | 2 | 7 | Careless, reflex 0.5, sprints over flowers |

## Talking to humans

Bots show human players what they want with an emoji over their head, for 3 seconds. They turn to whom they mean, and only show it when that player can see them (within 30 m, in view). They do not address each other this way.

- **Socialites invite** (👋🦌). A member of a herding team asks a human within 20 m, with their hands free, to come along: at most once a minute per human. A human who then walks up to them within 20 s is welcomed (👍) and counts as part of the team until they are 35 m away. Two socialites, one short of a team, ask a human to be the third, and give up after 20 s. If none of them has a bow or a blade, they only ask a human who does.
- **Socialites look for someone to play keep-up with** (👋🏐). One alone at a post, where it takes two to play, invites a human within 30 m and waits 20 s for them instead of giving up after 8 s. With a human near an empty field to ask, that field does not count as three times further away for it. A human gets at most one invitation a minute, whichever game it is for.
- **Pack hunters get angry** (😠) at a human who walks into a place that is full already: five others in a bloom or at a pigeon shoot, six at keep-up, eight at a hidden crown. It starts after 2 s, so walking through is fine, and repeats every 8 s. The emoji says "Too crowded here!", and a red line on the human's screen tells which full place it is about.
- **Lone wolves warn first**, the same way. If the human is still there 3 s after the first warning, they **shoot a stone** at them, together at most one every 6 s. One that carries a blade or a bow shows 😠 and goes to **kill** them instead, although that pays nothing: for up to 20 s, as long as it sees them within 35 m, and holding back while anyone else is in the way. With a shield it only looks angry.
- **In the Meadows bots attack nobody**, though some pick pockets. The slingshot is all that angry lone wolves use there; one that carries another weapon only looks angry. Bots take no revenge there and no contracts to kill or protect. They do fight a duel that a human calls.

The anger stops when the human leaves or the place is no longer full, except for one that is out to kill already. Whoever it kills reads as a ghost what for. Someone who was there before the crowd, or whom a drifting bloom reaches, is left in peace. Hermits keep to themselves.

## Behaviour in each game

### Flower hunt

Bots do not know where the blooms are either. A bot remembers for 40 s where it last saw flowers, or saw someone pick within 40 m, and heads there.

1. **Pick a flower.** Of the flowers it knows, it takes the nearest one. A flower someone else is already picking counts as 30 m further away, and one with another player standing within 3 m counts 8 m further. Its current target gets a 2 m bonus, so it does not dither between two flowers.
2. **Walk, then pick.** It sprints when far away, but walks the last 7 m so it does not trample anything. A careless bot only slows down at 2.5 m. In range, it holds E to pick.
3. **Search when it knows no flower.** It walks to random spots around its clue, and uses the Sixth sense (Q) if the bar is full enough. Without a clue it wanders across the map, 35 to 75 m at a time, and senses only when the bar is nearly full.

### Pigeon shoot

Only a bot with nothing but its slingshot goes for a pigeon shoot, and only to a spot where a flock is now (not one flying off). It walks into the area; it walks the last stretch, because sprinting near the flock scatters it.

- **Choosing a pigeon.** It waits for the pigeons to sit in a tree, and prefers a visible one about 10 m away. Only once in ten landings does it try one still coming down (a worse choice, and never one more than 18 m off), and then its aim is wild, so it nearly always misses. A pigeon someone with a slingshot is closer to counts 4 m worse, and one another bot aims at 12 m worse, so in a volley each bot has its own pigeon.
- **Finding a place to shoot from.** For a perched pigeon it tests 24 spots on rings 9 m and 12 m around the tree, and walks to the nearest one with open ground and no trunk in the way. If there is none, it ignores that pigeon for 8 seconds.
- **Aiming.** It aims where the pigeon will be when the stone arrives, plus a fresh random error each shot. The error is smaller for a sitting bird than a flying one. After each shot it takes up to 0.8 s extra to line up the next one, so a quick human can outshoot it. It holds its shot while someone stands in the line of fire, up to 12 m beyond the pigeon. If the flock goes up while it draws (someone else shot first), it lowers the slingshot instead of shooting at the sky, unless its stone goes with that first shot.
- **Someone in the way.** It does not shoot with someone in its line of fire. If they stay there for a second, it leaves that pigeon alone for 8 seconds, and goes for another one or moves on.
- **Volleys.** A team player (teamwork 0.5 or more: pack hunters and socialites) does not shoot when ready: the first one ready calls a volley 1 s ahead, and every team player at that flock draws so its stone goes with the others. Soloists shoot whenever they are ready, and so scatter the flock on the others.
- **Company.** For a soloist every other player at the hunt makes it count as further away; for a team player, up to three others make it count as closer.
- **No pigeon in sight.** It goes to the flock it hears (within 45 m), and waits at shooting distance while the flock circles in the sky. Hearing nothing, it walks among the hunt's trees, stopping 8 m short of each so it does not scatter what sits there.

### Keep-up

Keep-up needs company. An empty field with no ball counts as three times further away, and a bot alone at a field for 8 seconds gives up and leaves.

- **Who goes for which ball.** Balls are shared out the same way for every bot: the ball coming down first goes to the nearest bot, the next ball to the nearest remaining bot. With more than two bots, a bot without a ball races another for one it can reach in time, half the time. Bots never wait for a human.
- **Judging the landing.** A bot guesses the landing spot with an error of up to 1.6 m, less with good Sight and more when careless. The guess improves as the ball drops, down to 60% of the error. A ball just tossed by the post is easy to judge. A bad guess misses the ball.
- **Jumping.** It jumps at about the last moment that still meets the ball, so it touches it low. A human who jumps earlier meets the ball higher and steals the catch.
- **Passing.** It faces a teammate about one pass away from where it will catch, with a small error.
- **Serving.** The bot nearest the post with no ball to chase fetches a new one, until there is one ball for every two players.
- **Without a ball.** It stands about a pass away from where the nearest ball will be caught, or waits on a ring around the post.

### Herding

Only socialites herd deer, and never alone. The director brings them together, like a gang that hunts survivors:

1. **Form a team.** When at least three socialites with nothing on their hands are within 130 m of one of them, they form a team of three to five. At least one of them must have a bow or a blade, since a slingshot kills no deer. When too few socialites have one (two for every herd), one with the coins goes to buy a bow first. There are never more teams than herds. They gather first; who is not there after 45 seconds is left behind.
2. **Search.** They walk side by side, 22 m apart, to a place they have not searched yet, until one of them sees deer. What one sees, all know.
3. **Make a circle.** They spread evenly around the herd at 19 m, just too far for it to see them, walking around it rather than through it. A human close to the herd counts as part of the circle: the bots take the other sides.
4. **Close in.** When no gap in the circle is wider than about 140°, they all walk in at once. Around a cornered deer they draw the circle in together, evenly spread; once everyone is within 5 m the nearest one with a bow or a blade pounces. Each uses its bow or blade on a deer within 4.5 m (or a blade's reach), too close for it to dodge, but not with anyone in the way. One with a shield or a slingshot only holds the circle. When the herd breaks out, they make a new circle.

A team that kills nothing for two minutes breaks up, and its members play other games for a minute. A team that drops below three recruits, or breaks up. Bots do not shoot at deer from afar, and do not sneak up on them alone.

## Devils, angels and ghosts

A devil totem's quest gives a sword or a bow for hunting players. An angel totem's quest gives a shield for disarming them. Anyone hit by a weapon becomes a ghost until they reach a revival totem.

### Finding totems

A bot only goes for a totem it has found. When it knows no totem it would like, it casts the finding spell (T): a lone wolf looks for a devil totem, a pack hunter for an angel totem once there are devils, and a hermit or socialite for any totem, half of the time. It does not cast the spell among flowers, because there the Sixth sense is for flowers.

### Devil bots: hunting players

1. **Choose a victim.** It scores every player it can see, or saw or heard recently, by distance. A lost trail counts 8 m further, plus 1.5 m for every second since. A shield holder counts 25 m further (they can disarm), a just-revived player 30 m further, and players over 80 m away are ignored. Its current victim gets a 6 m bonus.
2. **Blade.** It runs in and swings in range. Against someone with a bow or crossbow, a bot without a shield sneaks from 32 m, around their line of sight and toward their back, and rushes the last 4.5 m. Once they have looked at it for 1.5 seconds, or draw at it, it zigzags toward them instead, and it runs straight while they reload. After 25 seconds of sneaking it just goes for them. A gang attacking a survival group does not sneak.
3. **Bow.** It keeps a 7 to 20 m distance with a clear line, steps sideways while drawing, and leads the target by its speed.
4. **Nobody around.** It gathers flowers, where players will come.

### Searching for a sneaker

When its victim slips out of sight, a devil searches from the last place it saw or heard them. Every spot it walks past counts as checked. It picks the next spot to check by weighing:

- the spot where the victim vanished (checked first),
- points ahead along the way they were moving,
- bushes and the near side of tree trunks, the places a sneaker hides,
- a ring of open ground for someone standing still in the open.

The search covers the distance a sneaker could have crept since, up to 26 m. Closer spots, spots ahead of the victim's direction, and good cover come first, with a little randomness so not every devil searches in the same order. When every spot is checked, the trail is cold and the devil forgets that player.

### Unarmed bots: hiding

An unarmed bot that sees someone armed within 22 m rolls once per devil quest whether to hide, by its caution (about 70% for hermits and socialites, 30% for lone wolves and pack hunters). If it hides, it sneaks to the nearest bush away from the threat. If there is none, it goes behind a tree, or else just away. It stays still until the devil is 32 m away or out of sight for 6 seconds. If the devil walks openly (not sneaking) within 3.5 m, the bot gives up hiding and sprints away for 3 seconds.

### Angel bots: disarming

An angel bot goes after the nearest devil it can see, or saw in the last 10 seconds, within 90 m. Within 4 m it raises the shield and walks into them behind it, which disarms them on contact. A disarmed devil stops being a devil, so the angel looks for the next one. With no devil in sight it performs the devil finding ritual (at most every 20 seconds, when its Sixth sense allows): it keeps still for 3 seconds, then follows the compass to the nearest devil. With nothing to go on, it gathers flowers and keeps watch.

A bot in a fight with a shield, alone or with a sword, defends itself. For each swing or shot aimed at it, it rolls its reflex once. On a success it raises the shield 0.2 seconds after the swing or draw starts, and keeps it up until the blow or arrow has landed. If it is too late for a shot, it zigzags.

### Duel bots: one opponent

A duel starts with a ritual instead of a totem: the player keeps still for 3 seconds and is then matched with anyone else looking for a duel. Both fight with the weapon they carry (a sword is lent to one who has none) for 10 minutes, and the winner takes 150 coins from the loser, or all they have.

- **Calling for a duel.** Each time a free bot picks a new goal, it may also call for a duel: lone wolves 10% of the time, pack hunters 5%, hermits and socialites 2%. It never calls while on a quest, as a ghost, or while picking flowers.
- **Answering.** While someone has an open call (not friends-only), a free bot answers now and then. Per second that is about 7% for a lone wolf, 4% for a pack hunter and 1.5% for a hermit or socialite.
- **Keeping still.** During a ritual the bot stands still and does nothing else. If it spots someone armed nearby, it breaks the ritual off and carries on as usual.
- **Fighting.** In a duel only the opponent counts. A bot fights them like a devil, with whatever it holds, when they are within 60 m and in sight. Otherwise it walks to where it last saw or sensed them, for up to 25 seconds. When that trail is cold, it keeps still for the compass ritual to sense them again, or gathers flowers until its Sixth sense allows the ritual.

### Thieves: someone else's pocket

In every zone, but how often differs (`Zone.thieves`): most in Frozen Hell, half as often in Midland (the average zone), and about a third as often in the Meadows. A free bot that is not playing keep-up or on its way to a survival looks every 5 seconds for a pocket to pick within 24 m: the closest player who stands still or moves slowly, does not sneak, is no threat, and has at least 20 coins. Then it rolls whether it wants to. In Frozen Hell lone wolves always do, hermits 80% of the time, pack hunters and socialites 30%; elsewhere those chances are lower by the zone's share. It walks up, sneaks the last 14 m around them to their blind spot, and holds E for 2 seconds. It gives up after 25 seconds, or when it finds they were robbed just before, and then leaves pockets alone for 10 seconds.

### Contracts bots make for each other

- **Protecting shops.** Where many devils roam (3 or more devil totems: the warzone), a bot that owns a shop offers 50 coins a minute for 3 minutes to whoever protects it, against 200 coins if it goes down. It makes a new contract when one ends, as long as it has the coins. It wants one protector: each one more would cost it as much again.
- **The law.** When someone who could take revenge comes back without it, a law totem stands there for 3 minutes. A bot that finds one may take it and hunt the killer, as if it were its own revenge: team players who like to fight most (2.4 times closer), hermits least (0.4). Not in the Meadows, where bots attack nobody.
- **Rewards on a killer.** A bot that comes back to life without swearing revenge, though it could have (so not after a devil or a duel), puts 150 coins on its killer now and then, for any number of hunters (peaceful bots 25% of the time, aggressive ones 10%).
- **Taking a contract.** An armed bot with nothing else on its hands notices a contract within 50 m, and judges the price, also of contracts humans make. Protecting must leave at least 20 coins a minute after what it expects to lose; a kill must pay at least 60. Then it rolls once per contract: team players like to protect, aggressive bots like to kill.
- **Standing guard.** A protector stays within 16 m, picks flowers that grow there, and fights devils that come within 35 m and anyone who just hit the building.
- **Hunting.** On a kill contract it goes on with what it does, and goes after the target when it sees them or can spare the Sixth sense to find them.

### Living bots: shopping

A living bot goes to the market when it is a little idle: it has just picked another game to play, or it is looking for flowers and knows of none. The market must be within 80 m. It buys random clothes or a song it does not own, for at most a third of its coins, and keeps enough for boots. It prefers an empty clothing slot or its first song. After a visit it does not go again for 2 minutes. It does not go while on a quest, in a duel or on its way to a totem.

### Ghost bots: shopping and reviving

- **Shopping.** Once per death, a ghost with coins goes to the nearest market (a shack, neutral or player-built) if the detour on the way to a revival totem is at most 30 m. It buys a random affordable item (clothes or a song) it does not own, preferring an empty clothing slot or its first song, and gives up after 20 seconds.
- **Reviving.** It picks a known revival totem at random, weighted toward near ones (1 / distance²) and away from totems other ghosts already head for. If it knows none, or only ones over 40 m away, it senses the way with Q. Meanwhile it roams 30 to 60 m at a time.

## Moving around the world

Bots cross the landscape with a path finder on a 1 m grid. It avoids boulders, trees and streams, uses bridges, and wraps around the map edge like the world does. Steep ground costs more, so paths go around a hill rather than over it.

- **Short and clear: straight.** Within 8 m and with a clear line, a bot walks straight at its target. Otherwise it follows a planned path, which it replans every 5 seconds or when the target moves more than 2.5 m. It skips ahead along the path whenever it can see a later point.
- **Dodging.** While walking, it steers around tree trunks, game totems and markers in the next 3.5 m.
- **Getting unstuck.** If it tries to move but has moved less than 15 cm for 0.8 seconds, it steps 3 m in a random direction and then replans.
- **Sprinting.** It sprints on long stretches when it has stamina to spare, and keeps a sprint going for at least 0.35 seconds so its speed does not flicker. Bots start in plain shoes, with a small stamina bar. When they can pay, are not on a quest, and a cobbler is within 80 m, they walk there and buy runner boots; they do not buy other boots yet. In both, stamina comes back only while they stand still.
- **Storm kites** (`game/src/sim/kiter.ts`). A bot with a shop in a village that a storm will pass over soon (a light one within a minute, a big one within 90 seconds) goes there, from up to 120 m, and pulls it the way that brings it furthest from that village. It never aims a storm at someone else's shops. Bots come to help whoever flies a kite and needs more of them, human or bot, on the same side, the more teamwork the likelier: at a big storm from 120 m until there are five on that side, at a light one from 60 m and only when someone else holds it back. A bot gives up when the storm has not followed for a while (35 seconds, at a big storm a minute).
- **Storms.** When a lightning circle shows near it, a bot runs from it after a reaction of 0.15 to 0.6 seconds (fixed for each bot). The ground under the cloud is wet and only sprint boots grip there, so a bot in any other boots walks out from under the cloud. A bot in sprint boots stays and goes for lightning glass within 15 m, as long as no bolt is marked on it. Since bots do not buy boots yet, only a bot put in sprint boots (in a test, say) farms the glass.

## Where bots come from

- **Solo game.** The start screen offers up to 100 bots. They start at random places on dry land across the map. Bigger crowds get more revival totems (5, plus 1 per 8 bots). (Markets are shacks: see above for when bots build them.)
- **Public game.** A public game always holds 40 players. Bots fill the places humans do not take: each human who joins replaces one bot, and each human who leaves brings one back.
- **Savings.** When a new game starts, about one in five bots, picked at random (always at least one), has 700 to 1800 coins; the others have none. So some build a shop in the first minutes, and a town may follow. Bots that come in later, for a human who left, have no savings (`SAVERS` and `SAVINGS` in `game/src/sim/roster.ts`).
- **Which bot leaves.** The one furthest from any human, preferring bots that are not in a game or on a quest.
- **Where a new bot appears.** Of six random spots, the one furthest from any human, so nobody sees it pop up.
- **Host changes.** The bots run on the hosting player's computer. When the host leaves and another player takes over, the bots carry on with the same personalities. A bot whose personality was lost gets a type by its player number and a reflex of 0.7.
