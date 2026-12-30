// SPDX-License-Identifier: CC0-1.0
/**
 * Kagero English passphrase word list
 *
 * - 1024 words (2^10), 10 bits each. The list is meant to be public: the strength comes from the
 *   number of words and from drawing them at random.
 * - Only nouns that can be drawn, because the 6 words go into one scene to remember them by
 *   (the sentences are in scene.ts).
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
acorn acrobat album alligator almond ambulance anchor android antenna anvil apple apricot apron
aquarium arm armchair artichoke artist asparagus asteroid astronaut athlete atlas atom avalanche
avocado award backpack backyard badger bag bagel baggage bagpipe bakery balcony balloon ballroom
bamboo bandage bandana banjo barley barnacle barrel baseball basement basket bathrobe bathtub
battery beacon beaker beanbag beanie beard beef beehive beetle bellhop belt bench bicycle binder
birch birdbath birdcage birdhouse biscuit bison blanket blazer blender blimp blossom blouse bluebell
blueberry bluebird blueprint boat bobcat bobsled bone bonfire bonnet bookcase bookmark bookshelf
boomerang bottle box boxer bracelet bracket brain bramble branch brass brick bridge briefcase bronze
brook brownie bubble bucket buckle buffalo bulb bulldozer bumblebee bumper bun bundle bungalow
bunker bunny burger burlap butler butterfly button cabbage cabin cabinet cactus cafe calendar camera
campfire campsite canal canary candle candy canoe canteen canvas capsule caramel caravan card
cardboard cardigan carnival carpenter carpet cartoon cartridge cashier casserole cassette castle
catapult catfish cavern cedar celery ceramic chair chalk champion charcoal chariot cheddar cheese
cheetah chef chemist cherry chess chestnut chicken chimney chipmunk chisel chive chocolate chopstick
chowder cider circus citrus clamp clarinet classroom cliff clipboard clock closet cloth clown
coaster cockatoo cockpit cocoa coconut coffee coleslaw collar comb comedian comet compass composer
computer condor confetti cookie copper corduroy cork corkscrew corner costume cottage cotton cougar
coupon courtyard cowbell cowboy coyote crab cradle cranberry crane cranny crayon cricket crocodile
crocus crossword crouton crumb crumpet crutch crystal cube cubicle cuckoo cucumber cufflink cup
cupboard cupcake curtain cushion custard cutlery cyclist daffodil daisy dancer dandelion denim
designer desk detective diamond diary dice dinner dinosaur diploma doctor document dog doll dolphin
domino donkey doodle door doorbell doorknob doormat doorway dragon dragonfly drape drawer dresser
driftwood drill drizzle drum drummer drumstick duck duckling dugout duke dumbbell dumpling dustpan
dynamo eagle earmuff earphone earplug earring eclair eel eggnog eggplant eggshell elbow elephant
elevator elf emblem emerald emperor engine envelope eraser escalator espresso evergreen eyebrow
falcon fan farmer farmhouse faucet fence fennel fern ferret ferry fiddler finch finger firefly
fireplace firewood fireworks fisherman flag flagpole flamingo flannel flask flipper flood flowerpot
flute folder football footprint footstep forest fortress fossil fountain fritter frog frosting fruit
fudge furnace gadget galaxy gallery garage garden gardener gargoyle garland garlic garnet gazebo
gazelle gecko gemstone genie genius gerbil giant gift giraffe glacier globe goblet goblin goggles
goldfish golf goose granola grapevine gravel grocery grotto grove guitar gull gumball gumdrop gutter
gym haddock hairbrush hairpin halibut hallway hamlet hammer hammock hamster handbag handrail hanger
harmonica harness hatbox hawk hayloft haystack hazel hazelnut headband headlight headline headphone
headstand hedge hedgehog heirloom helmet herb heron hiker hinge hippo hockey honey honeybee
honeycomb hoof hornet horseshoe hotel hourglass houseboat hubcap hummus husky hut hydrant hyena
iceberg icebox icicle icing igloo iguana incense inkblot inkwell inventor invoice iris island ivory
jackal jacket jackpot jade jaguar janitor javelin jeans jellyfish jigsaw journal jug juggler juice
jukebox jungle juniper jupiter kangaroo karate kayak kettle key keyboard keyhole kilt kimono kingdom
kiosk kitchen kite kitten kiwi knapsack koala ladder ladle ladybug lagoon lamb lampshade lantern
lanyard laptop lasso lava lavender lawnmower leaf leash lemon lemonade lemur lentil leopard letter
lettuce lifeboat lifeguard lightbulb lilac lily linen lion lipstick lizard load lobster locker
lollipop lotus luggage lunchbox magician magma magnet magnifier magnolia magpie mailbox mallard
mammoth manatee mango manhole mansion maple marble marigold marina marker marmalade mascara mascot
mask mat matchbox mattress meadow meerkat megaphone melon mercury mermaid meteor microwave milk
milkshake minivan mirror mistletoe mole mongoose monocle monorail monument moon moonbeam moonlight
mop moss motor motorboat mouse mousepad mousetrap muffin museum mushroom napkin nebula neck necklace
necktie nectarine needle newspaper nightgown nose notch notebook notepad nougat nozzle nugget nutmeg
nylon oasis oatcake oatmeal ocean octopus onion orange orca orchard orchestra orchid oriole ornament
osprey ostrich otter overalls owl oxygen oyster pad paddle padlock painter pamphlet pancake panda
pansy panther pantry papaya paperclip parachute parade parasol parcel parka parrot parsley parsnip
passport pasta patio peach peacock peanut pearl pebble pecan pelican pencil pendant pendulum penguin
penknife penny pepper periscope persimmon pesto pheasant phone piano pickle picture piglet pigtail
pillow pilot pinball pineapple pinecone pinwheel pipe piranha pirate pitcher pixel pizza planet
plank platter platypus player plug pluto plywood pocket pollen poncho pony ponytail popcorn poppy
porch porcupine porridge portrait possum postcard potato prawn primrose princess prism projector
propeller pudding pulley puma pumpkin puppet purse puzzle pyramid python quail queen quill rabbit
radiator radio raft rainbow raincoat raindrop rainstorm raisin raspberry raven razor recorder
redwood refill reindeer rhino ribbon riddle riverbank rivet robin robot rock rodeo rooftop rooster
rosemary rowboat ruler saffron sailboat sailor salad salami salmon salsa sand sandal sandbox
sandpaper sandstone sandwich sapphire sardine sash satchel saturn sausage sawdust saxophone scallop
scarecrow scarf scone scoop scooter scorpion screen scroll sculptor sculpture seagull seahorse
seaport seashell seatbelt seaweed sesame shadow shampoo shamrock shed sheet shelf shepherd shield
ship shirt shoebox shoehorn shoelace shoreline shovel shower shrimp shrine shutter sidecar skater
skeleton sketch skillet skipper skunk slingshot smoothie snail snake snapshot snorkel snow snowball
snowboard snowdrift snowflake snowman snowshoe sofa soybean spaceship sparrow spatula speaker
speedboat spider spinach spinner sponge spoon spotlight sprinkler spruce square squirrel stable
staircase stallion stamp stapler star stardust starfish starlight statue steamboat steamer stingray
stool stopwatch stork stove strainer stranger strap stroller strudel submarine sugar suitcase
sunbeam sundial sunflower sunroof sunscreen surfboard surfer sushi swan sweater swimsuit swing syrup
tablet tabletop taco tadpole tapestry tapioca tapir target tart tassel taxi teacher teacup teapot
teardrop teaspoon teddy telegram telegraph telephone telescope tent tentacle termite thermos thicket
thimble thistle thread thumb tiara tiger tinsel toadstool toboggan tofu token tomato toolbox tooth
toothless toothpick topaz tornado tortoise totem toucan towel tractor tray treadmill treasure
treehouse treetop trellis triangle tricycle trinket tripod tripwire trolley trombone trophy trousers
trout truck truffle tub tugboat tulip tuna tundra tunnel turbine turkey turnip turnover turnstile
turquoise turret turtle umbrella unicorn unicycle uniform vase vault vegetable veranda vest video
villa vine vinegar vineyard violin volcano wagon wallpaper walnut walrus wardrobe wasabi washcloth
wasp waterfall weasel webcam wheat whisker wildcat wildfire windmill window wok wombat workbench
workshop wristband yak yardstick yarn yearbook zebra zinnia zipper zodiac zoo
`
  .trim()
  .split(/\s+/)
