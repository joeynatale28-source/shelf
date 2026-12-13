/* Shelf smart search: the words the in-browser image model can tag a picture with.
   Each entry is "label" or "label: extra search words". The label goes into the prompt ("a photo of a dog");
   the extra words are stored with it, so "puppy", "pet" or "animal" also find a dog photo.
   "~label" is a catch-all the picture is compared against but never tagged with, so a logo or a close-up doesn't
   get forced into the nearest real word. Change this list freely: bump VOCAB_VERSION (and VERSION in smart.js
   to re-tag files already indexed). */
export const VOCAB_VERSION = 2;

export const OBJECTS = `
dog: puppy pet animal; cat: kitten pet animal; bird: animal; parrot: bird animal; duck: bird animal; chicken: bird hen animal; owl: bird animal; eagle: bird animal; pigeon: bird animal; swan: bird animal; penguin: bird animal
horse: pony animal; cow: cattle animal farm; pig: animal farm; sheep: lamb animal farm; goat: animal farm; rabbit: bunny pet animal; hamster: pet animal; guinea pig: pet animal; mouse: animal; squirrel: animal
deer: animal wildlife; bear: animal wildlife; fox: animal wildlife; wolf: animal wildlife; lion: animal wildlife; tiger: animal wildlife; elephant: animal wildlife; giraffe: animal wildlife; zebra: animal wildlife; monkey: animal wildlife; kangaroo: animal
fish: animal; goldfish: fish pet animal; shark: fish animal ocean; dolphin: animal ocean; whale: animal ocean; turtle: animal; frog: animal; snake: animal reptile; lizard: animal reptile; crab: animal; jellyfish: animal ocean
butterfly: insect; bee: insect; spider; ladybug: insect; dragonfly: insect
person: people human; man: person people; woman: person people; child: kid person people; baby: infant person people; group of people: crowd friends people; selfie: person face portrait; face: portrait person
car: vehicle; truck: vehicle; bus: vehicle; motorcycle: motorbike vehicle; bicycle: bike; scooter; train: railway; airplane: plane aircraft flight; helicopter: aircraft; boat: ship; sailboat: boat ship; kayak: boat; tractor: vehicle farm
traffic light: street; stop sign: sign street; street sign: sign; road: street
house: home building; apartment building: building; skyscraper: building city; bridge; tower; church: building; castle: building; tent: camping; barn: farm building; fence; door; window; stairs: staircase
chair: furniture; couch: sofa furniture; bed: bedroom furniture; table: furniture; desk: furniture office; bookshelf: books furniture; lamp; mirror; rug: carpet; pillow; blanket; clock; vase; plant: houseplant; flower: flowers; rose: flower flowers; sunflower: flower flowers; tulip: flower flowers; tree: trees; christmas tree: holiday christmas
laptop: computer; computer: desktop pc; keyboard: computer; computer mouse: computer; phone: smartphone mobile; tablet: ipad; television: tv screen; monitor: screen computer; camera: photography; headphones: audio; speaker: audio; game controller: gaming video game; video game: gaming
book: books reading; notebook: paper; pen: writing; pencil: writing; backpack: bag school; handbag: bag purse; suitcase: luggage travel; umbrella; glasses: eyeglasses; sunglasses; watch: wristwatch; ring: jewelry; necklace: jewelry; hat: cap; shoes: shoe sneakers; boots: shoes; shirt: clothes clothing; dress: clothes clothing; jacket: coat clothes clothing; jeans: clothes clothing
ball: sports; soccer ball: football sports; basketball: sports; baseball: sports; football: american football sports; tennis racket: tennis sports; golf: sports; skateboard: sports; surfboard: surfing sports; skis: skiing winter sports; snowboard: winter sports; swimming pool: pool swim swimming; trophy: award; medal: award
guitar: music instrument; piano: music instrument; drums: music instrument; violin: music instrument; microphone: music
pizza: food; burger: hamburger food; sandwich: food; hot dog: food; fries: french fries food; pasta: spaghetti food; noodles: ramen food; rice: food; sushi: food; salad: food; soup: food; steak: meat food; chicken dish: food; taco: tacos food mexican; bread: food bakery; cake: dessert food; birthday cake: cake birthday party dessert; cupcake: dessert food; cookie: cookies dessert food; donut: doughnut dessert food; ice cream: dessert food; chocolate: dessert food; pancakes: breakfast food; eggs: breakfast food; cereal: breakfast food
apple: fruit food; banana: fruit food; orange fruit: orange fruit food; strawberry: fruit food; grapes: fruit food; watermelon: fruit food; lemon: fruit food; vegetables: food; carrot: vegetable food; broccoli: vegetable food; tomato: vegetable food
coffee: cup drink cafe; tea: cup drink; wine: drink alcohol; beer: drink alcohol; cocktail: drink alcohol; juice: drink; water bottle: bottle drink; cup: mug; plate: dish; bowl: dish; fork: utensils; knife; kitchen utensils: cooking
toy: toys; teddy bear: toy stuffed animal; doll: toy; lego: toy bricks; balloon: balloons party; gift: present wrapped gift birthday christmas; candle: candles; fireworks: celebration new year; flag
money: cash bills; credit card: card payment; receipt: paper purchase; ticket: tickets; passport: travel document id; id card: identification card license; key: keys; tool: tools; scissors
car interior: car dashboard; steering wheel: car
~logo; ~icon; ~abstract pattern; ~plain background; ~text on a page; ~blurry photo; ~object
`;

export const SCENES = `
beach: ocean sea sand coast summer; ocean: sea water waves; lake: water; river: water stream; waterfall: water nature; pool: swimming pool water; underwater: ocean sea water
mountain: mountains hills hiking nature; forest: woods trees nature; field: grass meadow nature; desert: sand dunes; snow: winter snowy cold; ice: frozen winter; park: trees grass outdoors; garden: flowers plants yard; farm: countryside; island: beach ocean
sunset: sun evening dusk sky; sunrise: sun morning dawn sky; night sky: stars night; sky: clouds; rainbow: sky; storm: rain clouds weather; fog: mist weather; city: urban street buildings downtown; city at night: night lights urban; street: road city; highway: road cars; parking lot: cars
kitchen: cooking home indoors; living room: home indoors couch; bedroom: home indoors bed; bathroom: home indoors; office: work desk indoors; classroom: school; school: classroom; library: books; gym: workout fitness exercise; stadium: sports arena; restaurant: dining food; cafe: coffee shop; bar: pub drinks; store: shop shopping; supermarket: grocery store shopping; mall: shopping; museum: art; church interior: church; hospital: medical; airport: travel flight; train station: travel; concert: music stage live show; party: celebration friends; wedding: bride groom celebration; graduation: school ceremony celebration; birthday party: birthday celebration party; christmas: holiday decorations; halloween: holiday costume pumpkin; picnic: outdoors food; camping: tent outdoors; road trip: car travel; amusement park: rides fun
swim meet: swimming swimmer pool race sports; sports game: sports match team; playground: kids park; zoo: animals; aquarium: fish
~close-up photo; ~photo of an animal; ~portrait photo; ~photo of an object; ~graphic design; ~plain background; ~indoor room; ~outdoor scene
`;

// What kind of picture it is. Screens and paper are what OCR reads best.
export const KINDS = `
~photo; ~photo of an animal; ~photo of a person; ~photo of food; ~photo of a place; ~photo of an object; logo: brand icon; screenshot: screen capture; document: paper page text; handwritten note: handwriting notes text; whiteboard: notes text; sign with text: sign text; poster: text; drawing: sketch art; painting: art artwork; cartoon: illustration animation; map; chart: graph; meme: funny text; text message conversation: chat messages screenshot text
`;

// Kinds that likely hold text worth reading with OCR
export const TEXTY = ['screenshot', 'document', 'handwritten note', 'whiteboard', 'sign with text', 'poster', 'chart', 'meme', 'text message conversation', 'receipt', 'ticket', 'passport', 'id card', 'book', 'notebook', 'street sign', 'stop sign', 'map'];

export function parseVocab(src) {
  return src.split(/[;\n]/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.indexOf(':');
    const label = (i < 0 ? s : s.slice(0, i)).trim();
    return label.startsWith('~') ? { label: label.slice(1), extra: '', skip: true } : { label, extra: i < 0 ? '' : s.slice(i + 1).trim() };
  });
}
