// SPDX-License-Identifier: CC0-1.0
/**
 * Kagero English passphrase word list
 *
 * - 2048 words (2^11), 11 bits each. The list is meant to be public: the strength comes from the
 *   number of words and from drawing them at random.
 * - Lowercase a-z, 3 to 9 letters, no duplicates.
 * - No two words are one slip apart: one letter changed, added or left out, or two neighbors
 *   swapped. A slip of the pen gives a word that is not on the list, never another one that is.
 * - Left out by hand: words that sound like another, words spelled differently in American and
 *   British English, words that are hard to spell, and words about violence, illness or people's
 *   origin, looks or faith.
 * - Always joined with hyphens (without them, where one word ends is unclear and the strength
 *   would be counted wrong).
 *
 * Written for Kagero, not taken from another list.
 *
 * License: CC0 1.0 (the code of Kagero is under PolyForm Noncommercial)
 * To the extent possible under law, IndiePJ has waived all copyright and related or
 * neighboring rights to this word list. Full text: ./LICENSE-CC0-1.0.txt
 * https://creativecommons.org/publicdomain/zero/1.0/
 */
export const PASSPHRASE_WORDS_EN: readonly string[] = `
acorn acrobat active actor admiral admire adventure advice afternoon agile agree airport alarm
album alert algebra alligator almond alphabet alpine amaze amber ambulance anchor ancient
android angry ankle answer antelope antenna anthill anvil appear applaud applause apple apricot
apron aquarium arcade arch architect archway arena argue arm armchair arrive artichoke artist
asparagus aspen asteroid astronaut athlete atlas atom atrium attic author autumn avalanche
avenue avocado awake award baby backpack backyard badger bag bagel baggage bagpipe bakery
balance balcony ballad ballet balloon ballroom bamboo bandage bandana banjo bank banner barber
bargain barley barnacle barrel baseball basement basic basket bathe bathrobe bathtub battery
beacon beaker beanbag beanie beard bed beef beehive beetle beginner bellhop belly belt bench
bicycle bifocals binder bingo birch birdbath birdcage birdhouse birthday biscuit bison bitter
blanket blazer blender blimp blizzard bloom blossom blouse bluebell blueberry bluebird blueprint
boat bobbin bobcat bobsled body bold bone bonfire bonnet bonus bookcase bookmark bookshelf
boomerang borrow bottle boulevard bounce bowling box boxer bracelet bracket brain bramble branch
brass brave breakfast breath breezy brick bridge brief briefcase bright brisket broad bronze
brook broth brother brownie brush bubble bucket buckle budget buffalo bugle builder bulb
bulldozer bumblebee bumper bumpy bun bundle bungalow bunker bunny burger burlap butcher butler
butterfly button buzz cabbage cabin cabinet cable cactus cadence cadet cafe calendar calm camel
camera campfire campsite campus canal canary candle candy canoe canteen canvas canyon caper
capsule capture caramel caravan card cardboard cardigan careful carnival carpenter carpet carry
cartoon cartridge carve cashew cashier casserole cassette castle casual catapult catch catfish
cavern cedar celebrate celery cement century ceramic chair chalk champion change chapter
charcoal chariot chart chase cheddar cheek cheerful cheese cheetah chef chemist cherry chess
chestnut chicken child chimney chin chipmunk chipper chisel chive chocolate choice chopstick
chowder cider cinema circle circus citrus city clamp clarinet classic classroom clean clearing
cleaver clerk cliff clinic clipboard clock closet cloth cloudy clove clown clumsy coach coast
coaster cobbler cockatoo cockpit cocoa coconut code coffee coleslaw collar collect comb combine
comedian comet comma compare compass compete composer computer concert concrete condor confetti
connect contest cookie cool copper copy corduroy cork corkscrew corner cosmic cosmos costume
cottage cotton cougar count counter coupon courage courtyard cousin cowbell cowboy coyote crab
crackle cradle crafty cranberry crane cranny crater crawl crayon crazy cream create cricket
crimson crisp crocodile crocus crooked crossroad crossword crouton crumb crumpet crunchy crutch
crystal cube cubicle cuckoo cucumber cuddle cufflink cumin cup cupboard cupcake curfew curious
curly curtain cushion custard custom cutlery cutlet cycle cyclist cyclone cypress daffodil daisy
damp dancer dandelion dark date daughter dawn daybreak daydream daylight dazzling debate debut
decade decorate degree delicate deliver delta den denim dense dentist depot designer desk detail
detective diamond diary dice diesel dimple dinner dinosaur diploma dirt disco discount discover
dish distance district divide dizzy doctor document dog dogwood doll dolphin dome domino donkey
doodle door doorbell doorknob doormat doorway double downpour dozen drag dragnet dragon
dragonfly drama drape drawer dreamy dress dresser drift driftwood drill drive driveway drizzle
drop drought drowsy drum drummer drumstick dry duchess duck duckling duet dugout duke dumbbell
dumpling dustpan dusty dynamo eager eagle early earmuff earphone earplug earring earth easter
easy echo eclair eclipse edible editor eel effort eggnog eggplant eggshell elastic elbow
electric elegant element elephant elevator elf emblem emerald emperor empty enchant encore
endless energy engine engineer enjoy enormous enter envelope epic episode equator equinox eraser
escalator escape espresso essay evening event evergreen evidence examine exhale expert explorer
eyebrow fabric face falcon family famous fan fancy fanfare farewell farmer farmhouse fashion
father faucet fearless feed feisty fence fennel fern ferret ferry festival festive fiction
fiddler field fierce fiesta fig final finch finger firefly fireplace firewood fireworks firm
fisherman flag flagpole flame flamingo flannel flask flexible flicker flint flip flipper float
flood floral florist flowerpot fluffy flurry flute flutter fly foam focus foggy folder foliage
follow fondue football foothill footpath footprint footstep forehead forest formal fortress
fossil fountain fraction fragile frank free freedom freight fresh friend frisky fritter frog
frontier frosting frosty frown frozen fruit fudge furnace future fuzzy gadget galaxy gallery
gallop garage garden gardener gargoyle garland garlic garment garnet gazebo gazelle gear gecko
gemstone genie genius gentle gentleman gerbil gesture giant giddy gift giggle giraffe giver
glacier glade glance gleaming glitter globe glossy glow goalie gobble goblet goblin goggles
golden goldfish golf good goose gopher governor graceful grammar grand grandma granite granola
grapevine grassy gravel gravity gravy greasy greedy green grin grocery grotto group grouse grove
growl grumpy guard guess guide guitar gull gumball gumdrop gust gutter gym habit haddock
hairbrush hairpin half halibut hallway hamlet hammer hammock hamster handbag handrail handshake
hanger happy harmonica harmony harness harvest hasty hatbox hawk hayloft haystack hazel hazelnut
headband headlight headline headphone headstand health heart heather heavy hedge hedgehog height
heirloom helmet helpful herb heritage heron hiccup hidden highland highway hiker hillside hinge
hippo hobby hockey holiday holly homemade homework honest honey honeybee honeycomb hoof hope
hopeful hopscotch horizon hornet horseshoe hotel hourglass houseboat hubcap huge humble humid
hummus hundred hungry hurricane hurry husky hut hydrant hydrogen hyena iceberg icebox icicle
icing icy igloo iguana image imagine improve incense income index indigo inform inkblot inkwell
insect inspire instinct insulate interest inventor invoice iris iron island ivory jackal jacket
jackpot jade jaguar janitor javelin jaw jazz jeans jellyfish jigsaw joke jolt journal journey
joy jubilee jug juggler juice jukebox jumbo jump junction jungle juniper jupiter kangaroo karate
kayak keen keepsake kettle key keyboard keyhole khaki kidney kilogram kilt kimono kind kindling
kindness kingdom kiosk kitchen kite kitten kiwi knapsack kneel knuckle koala ladder ladle
ladybug lagoon lakeside lamb lampshade landlord landmark lane language lantern lanyard laptop
large lasso lasting latitude laugh launch laundry lava lavender lawnmower lawyer lazy leader
leaf learn leash lecture legend lemming lemon lemonade lemur lentil leopard letter lettuce
librarian lid lifeboat lifeguard light lightbulb lilac lily lime limit linen lion lipstick
lively lizard load lobster locker lodge logic logo lollipop lonely longitude lotus lounge loyal
lucky luggage lullaby lunar lunchbox lyric macaroon machine magazine magenta magic magician
magma magnet magnifier magnolia magpie mailbox mallard mammoth manager manatee mango manhole
manicure mansion maple marathon marble margin marigold marina mariner marker marmalade maroon
marsh marvel mascara mascot mask mat matchbox mattress mayor meadow meal mechanic meerkat
megaphone mellow melody melon memory mentor merchant mercury mermaid message messy meteor method
microwave midnight mighty migrate milk milkshake million minivan mint minute miracle mirror
mission mistletoe misty mix mocha modern modest moist molasses mole moment mongoose monocle
monogram monorail monsoon month monument moon moonbeam moonlight mop mosaic moss mother motion
motor motorboat motto mouse mousepad mousetrap movie mud muffin mulberry mural museum mushroom
music musician muslin mystery myth name nap napkin narrow nation natural navy neat nebula neck
necklace necktie nectar nectarine needle neon neptune nervous newspaper nickel nickname
nightfall nightgown nimble ninja noble noisy nomad nonsense nook north nose nostril notch
notebook notepad nothing notice nougat novel novelist nozzle nugget number nursery nutmeg nylon
oasis oatcake oath oatmeal object observe ocean octagon octopus office olive onion onyx open
opera opinion optician option orange orbit orca orchard orchestra orchid origin oriole ornament
osprey ostrich otter outback outdoors outfit outline outpost overalls owl oxygen oyster ozone
pack pad paddle padlock painter palace pamphlet pancake panda pansy panther pantry papaya
paperclip parachute parade paradise paragraph parasol parcel parchment parka parrot parsley
parsnip partner party passenger passport pasta pasture patchwork patchy patient patio patron
pattern pavement payphone peach peacock peanut pearl pebble pecan pelican penalty pencil pendant
pendulum penguin peninsula penknife penny pep pepper percent perfect perfume periscope persimmon
person pesto petunia pheasant phone photo phrase pianist piano pickle picnic picture piglet
pigment pigtail pillow pilot pinball pineapple pinecone pinwheel pipe piranha pirate pitcher
pixel pizza plaid planet plank plankton platinum platter platypus play player playful plaza plug
plumage plumber plush pluto plywood pocket pocketful poem poetry polite polka pollen poncho
ponder pony ponytail popcorn poppy popular porch porcupine porridge portable portal porter
portrait possum postcard potato potluck pottery power praise prawn precious prepare present
president pretty price prickly primrose princess prism private problem product professor project
projector promise proof propeller proper proud proverb prune public pudding puff pulley pulp
puma pumpkin pupil puppet purple purse puzzle pyramid python quack quail quaint quarter queen
quest question quicken quicksand quiet quill quirky quiver quiz rabbit radar radiator radio
radish raffle raft ragtime rainbow raincoat raindrop rainstorm raisin rally rapid rare rascal
raspberry rating rattle raven ravine razor ready realm reason rebound recess recipe record
recorder redwood referee refill reflect refuge refund regal region rehearsal reindeer relaxed
relish remember remote repair reply report reporter rescue restroom result reunion reward rhino
ribbon riddle rinse ripple riverbank rivet robe robin robot robust rock rodeo romance rooftop
roommate rooster rosemary rosy routine rowboat rubbery rugby ruler runaway runner rustic saffron
saga sailboat sailor salad salami salmon salsa salty samba sample sand sandal sandbox sandpaper
sandstone sandwich sapling sapphire sardine sash satchel satin saturn sauna sausage sawdust
saxophone saying scale scallop scamper scarecrow scarf scarlet scatter scenic schedule scholar
school schooner science scientist scone scoop scooter scorpion scout scratch screen scribble
scroll scrub sculptor sculpture seafood seagull seahorse seaport seashell seaside seatbelt
seaweed second secret seesaw senator sentence serenade series service sesame shack shadow
shampoo shamrock shape sharp shed sheet shelf shepherd shield shimmer shiny ship shirt shiver
shoebox shoehorn shoelace shore shoreline shoulder shovel shower shrimp shrine shrug shuffle
shutter shuttle shy sidecar sidewalk signal silent silky silo silver sincere single sister
sizzle skater skeleton sketch skill skillet skin skipper skunk skydive skyline slate sleepy
slice slingshot slipknot slippery slogan slope small smart smile smock smooth smoothie snail
snake snappy snapshot sneaky sneeze snorkel snow snowball snowboard snowdrift snowflake snowman
snowshoe snug soccer society sofa solar solid soup south southern soybean space spaceship spark
sparkle sparkling sparrow spatula speaker special spectrum speech speedboat speedy sphere spicy
spider spinach spine spinner spiral splash split sponge spoon sporty spotless spotlight spring
sprinkler sprout spruce spur squad square squash squeaky squeeze squiggle squirrel squirt stable
stadium stage staircase stairwell stallion stamp stapler star stardust starfish starlight
station statue steady steam steamboat steamer steer stencil step stereo stern steward sticker
sticky stingray stitch stomach stool stopwatch stork stormy stove strainer stranger strap
strategy streak street streetcar stretch striped stroller strong strudel stubborn student studio
stumble sturdy subject sublime submarine suburb subway success sudden sugar suitcase summer
summit sunbeam sundial sunflower sunlight sunrise sunroof sunscreen sunset sunshine supper
support surface surfboard surfer surgeon surprised sushi swallow swampland swan swatch sweater
sweep swift swim swimsuit swing swirl swivel symphony syrup system tabby tablet tabletop taco
tadpole tailgate talent tall tangerine tangle tapestry tapioca tapir target tart tartan tassel
taste taxi teacher teacup teammate teamwork teapot teardrop teaspoon teddy teenager telegram
telegraph telephone telescope tempest tempo tenant tender tennis tent tentacle termite terrace
terrain terrier textbook theme theory thermos thick thicket thimble thing thirsty thistle thorn
thread thrifty thumb thunder tiara tidal tiger tinsel tiptoe title toadstool toboggan today tofu
token tomato tomorrow tonic toolbox tooth toothless toothpick topaz topsoil tornado tortoise
total totem toucan tourist towel town towpath trace tractor tradition traffic trail tranquil
tray treadmill treasure treehouse treetop trekking trellis tremble trench trend triangle tribute
tricky tricycle trinket tripod tripwire triumph trivia trolley trombone trophy tropic tropical
trouble trousers trout truck true truffle tub tugboat tuition tulip tuna tundra tunnel turbine
turf turkey turnip turnover turnstile turquoise turret turtle tusk tutor tutorial tweed twig
twilight twist type typhoon umbrella umpire uncle uncover unfold unicorn unicycle uniform
universe unlock unpack unwrap upbeat update useful usher utensil vacant vacation valentine
valley value vanilla vantage varnish vase vault vegetable velvety vendor ventilate venus veranda
verse version vessel vest vibrant victory video videotape villa vine vinegar vineyard vinyl
violet violin viper vision visit visitor vitamin vivid vocal voice volcano volume vortex voyage
wagon walk walkway wallpaper walnut walrus waltz warbler wardrobe warehouse warmth wasabi
washcloth wasp water waterfall waterway wayside wealthy weasel weave webbing webcam wedding
weekend wet wharf wheat whimsical whisk whisker wicker wild wildcat wildfire wildlife windbreak
windmill window windy winery wingspan winking winter wisdom wise witness witty wobbly wok wombat
wooden woodland woodwind woolly word workbench worker workout workshop wristband yak yardstick
yarn yearbook yesterday yodel yummy zany zebra zenith zero zesty zigzag zinnia zipper zodiac zoo
`
  .trim()
  .split(/\s+/)
