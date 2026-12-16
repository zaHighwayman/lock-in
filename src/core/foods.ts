// Everyday foods the app knows from the start, so a recipe or a meal can be typed without looking anything up.
// Typical values per 100 g, rounded. A packet is always more exact, and the person's own foods come first.
import type { Food } from './model';

// name | other names, Finnish included | kcal | protein | carbs | fat | sodium mg
const LIST = `
Chicken breast|chicken, kana, broileri, kananrinta, broilerin filee, chicken fillet|105|23.5|0|1.2|60
Chicken breast, cooked|grilled chicken|160|31|0|3.5|75
Chicken thigh|kanankoipi, reisipala|130|19|0|6|75
Chicken mince|kanan jauheliha, broilerin jauheliha|145|19|0|7.5|70
Turkey breast|turkey, kalkkuna, kalkkunan rinta|110|24|0|1.5|60
Turkey mince|minced turkey, kalkkunan jauheliha|150|20|0|8|70
Beef mince 10 %|beef mince, minced beef, ground beef, mince, jauheliha, naudan jauheliha|170|20|0|10|70
Beef mince 5 %|lean beef mince, vähärasvainen jauheliha|130|21.5|0|5|65
Beef steak|steak, sirloin, pihvi, naudan sisäfilee|150|22|0|7|55
Beef, stewing|stewing beef, beef chuck, paisti, karjalanpaisti|150|21|0|7|60
Pork loin|pork, porsaan ulkofilee, pork fillet, sisäfilee|130|22|0|4.5|55
Pork mince|sika-nauta jauheliha, minced pork|230|18|0|17.5|65
Ham, sliced|ham, kinkku, keittokinkku|110|18|1|3.5|850
Bacon|pekoni|280|15|0.5|24|1000
Sausage|makkara, grillimakkara|240|11|5|20|800
Salmon|lohi, salmon fillet, kirjolohi|200|20|0|13|50
Cod|turska, seiti, white fish|78|18|0|0.7|70
Tuna in water|tuna, tonnikala, tonnikala vedessä|105|24|0|0.8|320
Tuna in oil|tonnikala öljyssä|185|25|0|9.5|350
Prawns|shrimp, katkarapu, katkaravut|75|17|0.5|0.7|500
Herring|silakka|130|16|0|7.5|80
Egg|eggs, kananmuna, kananmunat, muna|140|12.5|0.5|10|140
Egg white|valkuainen, egg whites|48|10.5|0.8|0.1|165
Tofu|tofu natural|135|14|2|8|10
Tempeh||190|19|8|10|10
Seitan||140|25|6|2|400
Pulled oats|nyhtökaura|190|28|10|3.5|400
Milk 1.5 %|milk, maito, kevytmaito|45|3.4|4.8|1.5|40
Skimmed milk|rasvaton maito, skim milk|33|3.5|4.8|0.1|40
Whole milk|täysmaito|63|3.3|4.7|3.5|40
Oat drink|oat milk, kaurajuoma, kauramaito|45|0.9|6.8|1.5|40
Soy drink|soy milk, soijajuoma|40|3.3|2.5|1.8|40
Quark|rahka, maitorahka|65|11|4|0.2|40
Skyr||60|11|4|0.2|45
Yoghurt, plain|yoghurt, yogurt, jogurtti, maustamaton jogurtti|60|4|5|2.5|50
Greek yoghurt|greek yogurt, turkkilainen jogurtti|120|5|4|10|50
Cottage cheese|raejuusto|90|13|2|3|300
Cheese 17 %|low-fat cheese, kevytjuusto|270|30|0|17|600
Cheese|edam, gouda, cheddar, juusto, grated cheese, juustoraaste|340|25|0|27|650
Mozzarella|mozzarellajuusto|250|18|2|19|350
Feta|fetajuusto, salad cheese, salaattijuusto|270|16|1|22|1100
Halloumi||320|22|2|25|1000
Parmesan|parmesaani|400|33|0|30|650
Cream cheese|tuorejuusto|240|6|4|22|350
Cream|ruokakerma, cooking cream|160|2.8|4.5|15|40
Sour cream|creme fraiche, ranskankerma, kermaviili|180|2.6|4|18|40
Butter|voi|740|0.6|0.6|82|10
Margarine|levite, margariini|540|0.2|0.5|60|350
Protein powder|whey, whey protein, heraproteiini, proteiinijauhe|380|78|7|5|200
Basmati rice, dry|rice, riisi, basmatiriisi, jasmine rice, white rice|355|8|78|0.8|2
Brown rice, dry|brown rice, täysjyväriisi|355|7.5|73|2.8|5
Rice, cooked|cooked rice, keitetty riisi|130|2.7|28|0.3|1
Pasta, dry|pasta, spaghetti, penne, fusilli, macaroni, makaroni|355|12.5|71|1.5|5
Wholegrain pasta, dry|wholegrain pasta, wholewheat pasta, täysjyväpasta|350|13|65|2.5|5
Pasta, cooked|cooked pasta, keitetty pasta|155|5.5|31|0.9|1
Noodles, dry|noodles, nuudelit, egg noodles, rice noodles|355|10|73|1.5|50
Couscous, dry|couscous, kuskus|360|12.5|72|1|10
Bulgur, dry|bulgur|345|12|69|1.5|10
Quinoa, dry|quinoa, kvinoa|365|14|62|6|5
Pearl barley|barley, ohra, ohrasuurimo|340|9.5|70|1.5|5
Oat flakes|oats, rolled oats, porridge oats, oatmeal, kaurahiutale, kaurahiutaleet, kaura|370|13|58|7|5
Muesli|mysli|365|10|62|7|20
Granola||440|10|62|16|50
Wheat flour|flour, plain flour, vehnäjauho, jauho|345|11|71|1.5|2
Cornstarch|maissitärkkelys, maizena, cornflour|350|0.3|86|0.1|5
Breadcrumbs|korppujauho|370|12|73|4|400
Rye bread|ruisleipä|225|8|41|1.5|450
Wholegrain bread|bread, leipä, täysjyväleipä, toast, sämpylä|245|9.5|41|3.5|430
White bread|vaalea leipä, paahtoleipä, baguette|260|8.5|49|3|450
Crispbread|näkkileipä, hapankorppu|340|10|63|2|450
Tortilla|wrap, wheat tortilla|300|8|49|7.5|500
Potato|potatoes, peruna, perunat|75|2|16|0.1|5
Sweet potato|bataatti|85|1.6|18|0.1|50
Chips, oven|fries, french fries, ranskalaiset|170|2.5|27|5|50
Red lentils, dry|lentils, red lentils, punaiset linssit, linssit|330|24|50|1.5|5
Green lentils, dry|green lentils, vihreät linssit|325|24|48|1.5|5
Kidney beans, canned|kidney beans, beans, kidneypapu, pavut|100|7|14|0.5|10
Black beans, canned|black beans, mustapapu, mustapavut|95|6.5|14|0.5|10
White beans, canned|white beans, cannellini, valkopapu, valkopavut|95|6.5|13|0.5|10
Chickpeas, canned|chickpeas, garbanzo, kikherne, kikherneet|120|7|17|2.5|10
Baked beans|beans in tomato sauce|85|4.8|13|0.5|350
Edamame||120|11|7|5|5
Hummus||280|7.5|13|21|400
Green peas|peas, herne, herneet, pakasteherne|75|5.5|10|0.5|5
Sweetcorn|corn, maissi|85|3|16|1.2|5
Broccoli|parsakaali|35|3.5|3|0.4|25
Cauliflower|kukkakaali|25|2|3|0.2|20
Cabbage|valkokaali, kaali, white cabbage|27|1.2|5|0.1|10
Brussels sprouts|ruusukaali|45|3.8|5|0.4|15
Kale|lehtikaali|40|3.5|4|0.8|35
Spinach|pinaatti|25|3|1|0.4|70
Lettuce|salad, salaatti, jäävuorisalaatti, romaine|14|1|2|0.2|10
Rocket|arugula, rucola|25|2.6|2|0.7|27
Tomato|tomatoes, tomaatti, cherry tomato, kirsikkatomaatti|20|0.8|3.5|0.2|5
Cucumber|kurkku|12|0.7|2|0.1|3
Bell pepper|pepper, paprika, red pepper, green pepper|30|1|5|0.3|3
Onion|sipuli, red onion, punasipuli, yellow onion|35|1|7|0.1|3
Leek|purjo|30|1.6|5|0.2|10
Spring onion|kevätsipuli|30|1.8|5|0.2|10
Garlic|valkosipuli|140|6|30|0.5|15
Ginger|inkivääri|80|1.8|15|0.8|13
Carrot|carrots, porkkana, porkkanat|35|0.8|7|0.2|60
Beetroot|punajuuri|42|1.6|8|0.1|65
Celery|varsiselleri|15|0.7|2|0.2|80
Celeriac|juuriselleri|40|1.5|6|0.3|90
Courgette|zucchini, kesäkurpitsa|17|1.2|2.5|0.3|8
Aubergine|eggplant, munakoiso|25|1|3.5|0.2|2
Mushrooms|mushroom, herkkusieni, sieni, sienet|22|3|1.5|0.3|5
Asparagus|parsa|20|2.2|2|0.1|2
Green beans|vihreä papu, haricots verts|30|1.8|4|0.2|5
Pumpkin|kurpitsa, butternut squash|40|1|8|0.1|4
Avocado|avokado|165|2|2|15|7
Olives|oliivi, oliivit|150|1|1|15|1500
Pickles|suolakurkku, maustekurkku|30|0.7|6|0.2|700
Frozen vegetables|vegetable mix, pakastevihannes, vihannessekoitus, wok vegetables|40|2.2|6|0.4|20
Crushed tomatoes|chopped tomatoes, canned tomatoes, tomaattimurska, passata|25|1.2|4|0.2|20
Tomato paste|tomato puree, tomaattipyree, tomaattisose|90|4.5|15|0.5|60
Coconut milk|kookosmaito|180|1.8|3|18|20
Coconut milk, light|light coconut milk, kevyt kookosmaito|75|0.8|2|7|15
Banana|bananas, banaani|90|1.1|20|0.3|1
Apple|apples, omena|52|0.3|12|0.2|1
Pear|päärynä|55|0.4|12|0.1|1
Orange|appelsiini|47|0.9|9|0.1|1
Mandarin|clementine, mandariini, klementiini|50|0.8|11|0.2|1
Grapes|viinirypäle, viinirypäleet|70|0.7|16|0.2|2
Kiwi|kiivi|60|1.1|11|0.5|3
Mango||65|0.8|14|0.4|1
Pineapple|ananas|52|0.5|12|0.1|1
Watermelon|vesimeloni|32|0.6|7|0.2|1
Mixed berries|berries, marjat, marjasekoitus|40|0.8|7|0.4|1
Blueberries|mustikka, mustikat, bilberries|45|0.7|8|0.5|1
Strawberries|mansikka, mansikat|35|0.7|7|0.2|1
Raspberries|vadelma, vadelmat|38|1.2|5|0.6|1
Lingonberries|puolukka, puolukat|50|0.5|9|0.7|1
Raisins|rusina, rusinat|305|3|72|0.5|15
Dates|taateli, taatelit|290|2.5|69|0.3|2
Lemon|sitruuna, lemon juice, lime|25|0.4|5|0.2|1
Almonds|almond, manteli, mantelit|600|21|7|52|1
Walnuts|saksanpähkinä, saksanpähkinät|670|15|7|65|2
Cashews|cashew, cashewpähkinä|580|18|27|44|10
Peanuts|peanut, maapähkinä, maapähkinät|590|26|11|49|10
Mixed nuts|nuts, pähkinä, pähkinät|600|18|14|52|5
Peanut butter|maapähkinävoi|610|25|13|50|350
Chia seeds|chia, chia-siemen|440|17|5|31|15
Flaxseed|pellavansiemen, pellavansiemenet|480|19|5|38|30
Pumpkin seeds|kurpitsansiemen|570|30|11|47|7
Sunflower seeds|auringonkukansiemen|590|21|15|50|5
Sesame seeds|seesaminsiemen|590|18|10|51|11
Olive oil|oil, öljy, oliiviöljy|900|0|0|100|0
Rapeseed oil|canola oil, rypsiöljy, vegetable oil, sunflower oil|900|0|0|100|0
Coconut oil|kookosöljy|890|0|0|99|0
Mayonnaise|majoneesi|690|1|2|75|500
Ketchup|ketsuppi|105|1.3|23|0.2|900
Mustard|sinappi|120|6|9|6|1100
Soy sauce|soijakastike|70|8|7|0.1|5600
Pesto||430|5|6|43|900
Salsa||40|1.2|7|0.3|500
Sweet chilli sauce|sweet chili|200|0.4|48|0.3|800
Stock cube|liemikuutio, bouillon|250|12|20|14|20000
Vinegar|etikka, balsamic vinegar, balsamico|60|0.3|12|0|10
Honey|hunaja|325|0.4|81|0|4
Sugar|sokeri|400|0|100|0|0
Jam|hillo|190|0.4|45|0.2|10
Maple syrup|vaahterasiirappi, syrup, siirappi|265|0|67|0|10
Cocoa powder|cocoa, kaakao, kaakaojauhe|360|20|14|21|20
Dark chocolate|chocolate, suklaa, tumma suklaa|570|8|35|43|10
Milk chocolate|maitosuklaa|540|7|57|31|80
Crisps|potato chips, perunalastut, sipsit|530|6|51|33|500
Biscuit|cookie, keksi|480|6|65|21|350
Ice cream|jäätelö|200|3.5|24|10|70
Pizza|frozen pizza, pakastepizza|250|10|30|10|550
Karelian pasty|karjalanpiirakka|200|5|34|4.5|400
Orange juice|juice, appelsiinimehu, mehu|45|0.7|10|0.1|2
Cola|soft drink, limsa, limonadi|42|0|10.5|0|5
Coffee|kahvi, black coffee|1|0.1|0|0|2
Yeast|hiiva|105|16|8|2|30
Baking powder|leivinjauhe|160|5|38|0|11000
Black pepper|mustapippuri|250|10|38|3|20
Paprika powder|paprikajauhe|280|14|34|13|70
Chili flakes|chili, chilli, chilihiutale|320|12|50|17|30
Curry powder|curry, currymauste|330|12|30|14|50
Cumin|juustokumina, jeera|375|18|44|22|170
Cinnamon|kaneli|250|4|28|1.2|10
Turmeric|kurkuma|310|10|44|3|30
Oregano||265|9|25|4|25
Basil|basilika|25|3|1.5|0.6|5
Parsley|persilja|36|3|6|0.8|56
Coriander|cilantro, korianteri|23|2|1|0.5|45
Dill|tilli|43|3.5|5|1|60
`;

export const FOOD_CATALOG: Food[] = LIST.trim()
  .split('\n')
  .map((l) => {
    const [name, also, ...n] = l.split('|');
    const [kcal, protein, carbs, fat, sodiumMg] = n.map(Number);
    return {
      id: `c-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')}`,
      updatedAt: 0,
      name,
      per100: { kcal, protein, carbs, fat, sodiumMg },
      source: 'fineli' as const,
      aliases: also ? also.split(',').map((a) => a.trim()) : undefined,
    };
  });

/** The person's own foods first, then every built-in one they don't already have. */
export function mergeFoods(own: Food[]): Food[] {
  const known = new Map(FOOD_CATALOG.map((f) => [f.name.toLowerCase(), f]));
  const mine = own.map((f) => ({ ...f, aliases: f.aliases ?? known.get(f.name.toLowerCase().trim())?.aliases }));
  const have = new Set(own.map((f) => f.name.toLowerCase().trim()));
  return [...mine, ...FOOD_CATALOG.filter((f) => !have.has(f.name.toLowerCase()))];
}
