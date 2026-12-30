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
acorn acrobat airport album alligator almond ambulance anchor android ankle antelope antenna anthill
anvil apple apricot apron aquarium arm armchair artichoke artist asparagus asteroid astronaut
athlete atlas avalanche avocado backpack backyard badger bag bagel bagpipe bakery balcony balloon
ballroom bamboo bandage bandana banjo banner barley barnacle barrel baseball basket bathrobe bathtub
battery beaker beanbag beanie beard bed beef beehive beetle bellhop belly belt bench bicycle binder
birdbath birdcage birdhouse biscuit bison blanket blazer blender blimp blossom blouse bluebell
blueberry bluebird blueprint boat bobcat bobsled bone bonfire bonnet bookcase bookmark bookshelf
boomerang bottle box bracelet bracket brain bramble branch brass breakfast brick bridge briefcase
bronze brook brownie brush bubble bucket buckle buffalo builder bulb bulldozer bumblebee bumper bun
bundle bungalow bunker bunny burger butcher butler butterfly button cabbage cabin cabinet cable
cactus cafe calendar camel camera campfire canal canary candle candy canoe canteen canvas canyon
caramel caravan card cardboard cardigan carnival carpenter carpet cartoon cartridge cashier
casserole cassette castle catapult catfish cavern cedar celery ceramic chair chalk champion charcoal
chariot cheddar cheek cheese cheetah chef chemist cherry chess chestnut chicken chimney chin
chipmunk chisel chive chocolate chopstick chowder cider circus citrus city clamp clarinet classroom
cliff clipboard clock closet cloth clown coaster cockatoo cockpit cocoa coconut coffee coleslaw
collar comb comedian comet compass composer computer condor confetti cookie copper cork corkscrew
corner costume cottage cotton cougar coupon courtyard cowbell cowboy coyote crab cradle cranberry
crane cranny crater crayon cricket crocodile crocus crossword crouton crumb crumpet crutch crystal
cube cubicle cuckoo cucumber cufflink cup cupboard cupcake curtain cushion custard cutlet cyclist
daffodil daisy dancer dandelion denim dentist designer desk detective diamond diary dice dinner
dinosaur diploma doctor document dog doll dolphin domino donkey doodle door doorbell doorknob
doormat dragon dragonfly drape drawer dresser driftwood drill driveway drizzle drum drummer
drumstick duck duckling dugout duke dumbbell dumpling dustpan dynamo eagle earmuff earphone earplug
earring eclair eel eggnog eggplant eggshell elbow elephant elevator elf emerald emperor engine
engineer envelope eraser escalator espresso evergreen eyebrow falcon fan farmer farmhouse father
faucet fence fennel fern ferret ferry fiddler finch finger firefly fireplace firewood fireworks
fisherman flag flagpole flame flamingo flask flipper florist flowerpot flute folder football
footprint footstep forest fortress fossil fountain fritter frog fruit fudge furnace galaxy gallery
garage garden gardener gargoyle garland garlic garment gazebo gazelle gecko gemstone genie genius
gentleman gerbil giant gift giraffe glacier globe goblet goblin goggles goldfish golf goose grandma
granola grapevine grotto grove guitar gull gumball gumdrop gutter gym hairbrush hairpin hamlet
hammer hammock hamster handbag handrail hanger harmonica harness hatbox hawk hayloft haystack hazel
hazelnut headband headlight headphone hedge hedgehog helmet herb heron hiker hinge hippo hockey
honey honeybee honeycomb hoof hornet horseshoe hotel hourglass houseboat hubcap hummus hurricane
husky hut hydrant hyena iceberg icebox icicle icing igloo iguana inkblot inkwell iris island ivory
jackal jacket jade jaguar janitor javelin jeans jellyfish jigsaw jug juggler juice jukebox jungle
kangaroo karate kayak kettle key keyboard keyhole kilt kimono kingdom kiosk kitchen kite kitten kiwi
knapsack koala ladder ladle ladybug lagoon lamb lampshade lantern lanyard laptop lasso lava lavender
lawnmower lawyer leaf leash lemon lemonade lemur leopard letter lettuce lifeboat lifeguard lightbulb
lilac lily lion lipstick lizard load lobster locker lollipop lotus luggage lunchbox magazine
magician magma magnet magnifier magnolia magpie mailbox mammoth manatee mango manhole mansion maple
marble marigold marina marker marmalade mascara mascot mask mat matchbox mattress meadow meerkat
megaphone melon mermaid meteor microwave milk milkshake minivan mirror mistletoe mole mongoose
monocle monorail monument moon mop moss motor motorboat mouse mousepad mousetrap movie muffin museum
mushroom music napkin neck necklace necktie nectarine needle newspaper nightgown nose notch notebook
notepad nougat nugget nutmeg oasis oatcake oatmeal ocean octopus onion orange orca orchard orchestra
orchid ornament osprey ostrich otter overalls owl oxygen oyster pad paddle padlock painter pancake
panda pansy panther pantry papaya paperclip parachute parade parasol parka parrot parsley parsnip
passport pasta peach peacock peanut pearl pebble pecan pelican pencil pendant pendulum penguin
penknife penny pepper periscope persimmon pheasant phone photo pianist piano pickle picture piglet
pigtail pillow pilot pinball pineapple pinecone pipe piranha pirate pitcher pixel pizza planet plank
platter platypus player plug plumber pluto plywood pocket pollen poncho pony ponytail popcorn poppy
porch porcupine porridge porter portrait possum postcard potato prawn primrose princess prism
projector propeller pudding pulley puma pumpkin puppet purse puzzle pyramid python quail queen quill
rabbit radiator radio radish raft rainbow raincoat raindrop rainstorm raisin raspberry raven razor
recorder redwood refill reindeer rhino ribbon riddle riverbank rivet robe robin robot rock rodeo
rooftop rooster rosemary rowboat ruler runner sailboat sailor salad salami salmon salsa sand sandal
sandbox sandpaper sandstone sandwich sapling sapphire sardine sash satchel saturn sauna sausage
sawdust saxophone scallop scarecrow scarf school scientist scone scoop scooter scorpion screen
scroll sculptor sculpture seagull seahorse seaport seashell seatbelt seaweed shadow shampoo shamrock
shed sheet shelf shepherd shield ship shirt shoebox shoehorn shoelace shoreline shovel shower shrimp
shrine shutter sidewalk skater skeleton sketch skillet skipper skunk slingshot smoothie snail snake
snapshot snorkel snow snowball snowboard snowdrift snowflake snowman snowshoe sofa soup soybean
spaceship sparrow spatula speaker speedboat spider spinach spinner sponge spoon spotlight sprinkler
square squirrel stable stadium staircase stallion stamp stapler star stardust starfish statue
steamboat steamer stingray stool stopwatch stork stove strainer stranger strap street stroller
strudel submarine subway sugar suitcase sunbeam sundial sunflower sunrise sunroof sunscreen sunset
surfboard surfer surgeon sushi swan sweater swimsuit swing syrup tablet tabletop taco tadpole
tapestry tapioca tapir target tart tassel taxi teacher teacup teapot teardrop teaspoon teddy
telegram telegraph telephone telescope tent tentacle termite thermos thicket thimble thistle thread
thumb tiara tiger tinsel toadstool toboggan tofu token tomato toolbox tooth toothless toothpick
topaz tornado tortoise totem toucan tourist towel tractor tray treadmill treasure treehouse treetop
triangle tricycle tripod tripwire trolley trombone trophy trousers trout truck truffle tub tugboat
tulip tuna tunnel turbine turkey turnip turnover turnstile turquoise turret turtle tusk tutor twig
typhoon umbrella unicorn unicycle uniform vase vault veranda vest video villa vine vinegar vineyard
violin volcano wagon wallpaper walnut walrus wardrobe wasabi washcloth wasp waterfall weasel webcam
wedding wheat whisk whisker wildcat wildfire windmill window wok wombat workbench workshop wristband
yak yardstick yarn yearbook zebra zinnia zipper zoo
`
  .trim()
  .split(/\s+/)
