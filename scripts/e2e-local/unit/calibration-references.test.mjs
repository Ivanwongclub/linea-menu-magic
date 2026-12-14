import assert from "node:assert/strict";
import test from "node:test";
import { CALIBRATION_REFERENCE_ALTERNATES, CALIBRATION_REFERENCE_SOURCES, safeHttpsUrl } from "../../../src/features/editor/pages/calibrationReferences.ts";
import { WINC_FINISHES } from "../../../src/features/editor/pages/wincRecipes.ts";

test("each WINC recipe has an attributed public visual reference explicitly marked non-WINC", () => {
  assert.equal(CALIBRATION_REFERENCE_SOURCES.length, WINC_FINISHES.length);
  for (const finish of WINC_FINISHES) {
    const reference = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === finish.id);
    assert.ok(reference, `missing public reference for ${finish.id}`);
    assert.ok(reference.label.length > 3);
    assert.match(reference.relationship, /not|differ|may/i);
    assert.match(reference.sourceUrl, /^https:\/\//);
    assert.match(reference.imageUrl, /^https:\/\//, `missing direct sample image for ${finish.id}`);
  }
  assert.equal(new Set(CALIBRATION_REFERENCE_SOURCES.map(item => item.finishId)).size, WINC_FINISHES.length);
});

test("public sample image and attribution are independently addressable HTTPS resources", () => {
  for (const reference of CALIBRATION_REFERENCE_SOURCES) {
    assert.ok(safeHttpsUrl(reference.imageUrl), `unsafe sample image URL for ${reference.finishId}`);
    assert.ok(safeHttpsUrl(reference.sourceUrl), `unsafe source page URL for ${reference.finishId}`);
    assert.notEqual(reference.imageUrl, reference.sourceUrl, `${reference.finishId} should retain a separate attribution page`);
  }
});

test("Pearl Nickel reference distinguishes Croft's soft warm plating description from measured iridescence", () => {
  const pearlNickel = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-PEARL-NICKEL");
  assert.match(pearlNickel.relationship, /dull matte nickel plating over brass with a hint of yellow pearls/i);
  assert.match(pearlNickel.relationship, /not strong angle-dependent iridescence/i);
  assert.match(pearlNickel.relationship, /not a WINC sample or controlled optical measurement/i);
});

test("sourced antique metal examples state their distinct external process and substrate", () => {
  const antiqueBrass = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-BRASS");
  const antiqueCopper = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-COPPER");
  const antiqueSilver = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  assert.match(antiqueBrass.relationship, /hand-finished brushed process.*oxidation and light hand-burnishing.*not WINC measurements or a WINC factory sample/i);
  assert.match(antiqueCopper.relationship, /Owner-designated digital appearance target.*pre-patinated antique copper.*not a physical WINC sample/i);
  assert.match(antiqueSilver.relationship, /92\.5% silver plate on polished solid brass.*differ from WINC/i);
});

test("Rose Gold's reference discloses the supplier's non-contractual image and sample-form difference", () => {
  const roseGold = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ROSE-GOLD");
  assert.ok(roseGold);
  assert.match(roseGold.relationship, /illustrative\/non-contractual.*sample is rounded rectangular.*broad hue and radial-brush comparison/i);
});

test("Rose Gold retains a linear-brushed Verotti disc as a limited supplemental comparison", () => {
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ROSE-GOLD");
  assert.ok(alternate);
  assert.match(alternate.label, /Brushed Rose Gold disc.*Verotti/i);
  assert.match(alternate.relationship, /labels this finish Brushed Rose Gold.*vertical linear brushing.*differs from the primary Ma Salle image's radial brushing.*not a WINC sample/i);
  assert.equal(alternate.sourceUrl, "https://verotti.com/products/brushed-rose-gold-brg");
  assert.equal(alternate.imageUrl, "https://verotti.com/cdn/shop/files/0015_Red-Copper.png?v=1745892548&width=2048");
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
});

test("Rose Gold has a verified Radomonte radial-disc comparison without changing its primary", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ROSE-GOLD");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ROSE-GOLD" && item.label.includes("Radomonte"));
  assert.ok(primary);
  assert.ok(alternate);
  assert.equal(primary.label, "Brushed rose gold · Ma Salle de Bain");
  assert.match(alternate.label, /Roseè PVD radial-brushed disc.*Radomonte/i);
  assert.match(alternate.relationship, /393×393.*radial-brushed center and concentric raised rings.*not a WINC sample.*Ma Salle reference remains the primary/i);
  assert.equal(alternate.sourceUrl, "https://www.radomonte.it/en/brand/finishes-tapware-steel");
  assert.equal(alternate.imageUrl, "https://www.radomonte.it/img/public/FINITURE_PVD_393x393_Rosee.png");
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("Antique Silver uses the isolated flat disc as primary and retains the engraved sample as context", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(primary.label, /flat-disc sample.*A&H Brass/i);
  assert.match(primary.relationship, /50 mm flat sample.*92.5% silver plate.*owner-selected digital appearance target.*not a WINC physical sample/i);
  assert.match(alternate.label, /engraved round finish.*P\.E\. Guerin/i);
  assert.match(alternate.relationship, /engraved logo and decorative border.*less suitable.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
});

test("Antique Brass uses the owner-selected brushed A&H disc and retains contextual alternatives", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-BRASS");
  const alternates = CALIBRATION_REFERENCE_ALTERNATES.filter(item => item.finishId === "WINC-ANTIQUE-BRASS");
  assert.ok(primary);
  assert.match(primary.label, /Brushed Antique Brass sample.*A&H Brass/i);
  assert.match(primary.imageUrl, /ahbrass\.co\.uk\/cdn\/shop\/files\/brushed-antique-brass/);
  assert.match(primary.relationship, /owner-selected online appearance target.*not WINC measurements or a WINC factory sample/i);
  assert.equal(primary.sourceUrl, "https://ahbrass.co.uk/products/finish-sample");
  assert.equal(primary.imageUrl, "https://ahbrass.co.uk/cdn/shop/files/brushed-antique-brass_400x.jpg?v=1201931445627000779");
  assert.ok(alternates.some(item => /Classic Brass/.test(item.label)));
  assert.ok(alternates.some(item => /Valley City Plating/.test(item.label)));
  const casson = alternates.find(item => /Casson Hardware/.test(item.label));
  const arlowe = alternates.find(item => /Arlowe Hardware/.test(item.label));
  const chroma = alternates.find(item => /Chroma Sparks/.test(item.label));
  assert.ok(casson);
  assert.ok(arlowe);
  assert.ok(chroma);
  assert.match(casson.relationship, /flat Antique Brass sample tile.*smooth, even brown-gold face with fine horizontal brushing and little visible dark oxidation.*not as the patina target.*not a WINC physical sample/i);
  assert.equal(casson.sourceUrl, "https://cassonhardware.com/products/cbh-finish-sample?variant=40652288000154");
  assert.equal(casson.imageUrl, "https://cassonhardware.com/cdn/shop/files/Charlie-Finish-Sample-Finish-Samples-casson_hardware-11_1200x.png?v=1773878081");
  assert.match(arlowe.label, /Antique Brass arch swatch.*Arlowe Hardware/i);
  assert.match(arlowe.relationship, /solid brass.*electroplated to preserve patina.*1200×1200.*vertical brushing.*prevent treating it as an oxidation-distribution or measured colour target.*not a WINC physical sample/i);
  assert.equal(arlowe.sourceUrl, "https://arlowehardware.com/product/finish-swatch/");
  assert.equal(arlowe.imageUrl, "https://arlowehardware.com/wp-content/uploads/2026/03/arlowe-finish-swatch-antique-brass.webp");
  assert.match(chroma.label, /Mottled Brass patina panel.*Chroma Sparks/i);
  assert.match(chroma.relationship, /softly mottled tone variation.*1500×1500.*qualitative patina morphology\/scale reference.*differ from the owner-selected A&H.*not a WINC physical sample/i);
  assert.equal(chroma.sourceUrl, "https://chromasparks.com/agedbrass-dark");
  assert.equal(chroma.imageUrl, "https://images.squarespace-cdn.com/content/v1/5d8f2a13b91206616daabed1/8b06111d-66ce-49e8-9ea8-f4c0030c54ef/MottledBrass_WebsiteFinishes_2026_01.jpg");
  const rutland = alternates.find(item => /Rutland London/.test(item.label));
  assert.ok(rutland);
  assert.match(rutland.label, /Antique Brass round sample.*tone and brush context/i);
  assert.match(rutland.relationship, /hand-finished Hampshire sample.*living finish.*broad face tone and fine brushed texture.*not use it to estimate oxide coverage or morphology, measured colour, process equivalence, or claim a WINC match.*not a WINC physical sample/i);
  assert.equal(rutland.sourceUrl, "https://rutlandlondon.co.uk/products/antique-brass-sample");
  assert.equal(rutland.imageUrl, "https://cdn.shopify.com/s/files/1/0269/8041/7600/files/AntiqueBrass-Tile_2048x2048.jpg?v=1685607143");
  assert.ok(safeHttpsUrl(rutland.sourceUrl));
  assert.ok(safeHttpsUrl(rutland.imageUrl));
  for (const alternate of alternates) {
    assert.ok(safeHttpsUrl(alternate.imageUrl));
    assert.ok(safeHttpsUrl(alternate.sourceUrl));
  }
});

test("Antique Copper offers a macro patina detail with its tight crop disclosed", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-COPPER");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-COPPER");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Antique Copper patina edge detail.*A&H Brass/i);
  assert.match(alternate.relationship, /pure copper plating.*satin-finished brass.*hand distressed and lacquered.*50 mm flat discs.*tight crop.*not a full-disc view.*local patina\/burnished contrast.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Antique Copper uses the owner-designated whole-disc image as its primary Lab reference", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-COPPER");
  assert.ok(primary);
  assert.match(primary.label, /Antique Copper isolated sheet sample.*Metal Offcuts/i);
  assert.match(primary.relationship, /Owner-designated digital appearance target.*pre-patinated antique copper.*full circular sample.*not a physical WINC sample/i);
  assert.equal(primary.sourceUrl, "https://metaloffcuts.co.uk/metal-finish-visual-guide/");
  assert.equal(primary.imageUrl, "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png");
  assert.ok(safeHttpsUrl(primary.imageUrl));
  assert.ok(safeHttpsUrl(primary.sourceUrl));
});

test("Antique Copper retains Valley City's electro-oxide photo as a supplementary comparison", () => {
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-COPPER" && /Valley City/.test(item.label));
  assert.ok(alternate);
  assert.match(alternate.relationship, /Supplementary third-party comparison.*multi-piece image.*not the isolated whole-disc appearance target/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
});

test("Antique Brass retains Classic Brass as a raised-rim supplementary comparison", () => {
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-BRASS");
  assert.ok(alternate);
  assert.match(alternate.label, /Antique Brass AB isolated round coupon.*Classic Brass/i);
  assert.match(alternate.relationship, /Supplementary third-party comparison.*hand-polishing.*custom oxidation.*finishing-wheel highlights.*clear acrylic lacquer.*raised rim adds a geometry-driven dark ring.*not a photographed WINC sample/i);
  assert.equal(alternate.sourceUrl, "https://classicbrass.com/finishes/");
  assert.equal(alternate.imageUrl, "https://classicbrass.com/wp-content/uploads/2025/02/Antique-Brass-AB-Top-View.jpg");
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
});

test("Antique Brass offers a face-on sample tile for colour and brushing context", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-BRASS");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-BRASS" && /Rutland London/.test(item.label));
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Antique Brass round sample.*Rutland London.*tone and brush context/i);
  assert.match(alternate.relationship, /Optional supplementary third-party digital comparator.*hand-finished Hampshire sample.*living finish.*broad face tone and fine brushed texture.*not use it to estimate oxide coverage or morphology, measured colour, process equivalence, or claim a WINC match.*not a WINC physical sample/i);
  assert.equal(alternate.sourceUrl, "https://rutlandlondon.co.uk/products/antique-brass-sample");
  assert.equal(alternate.imageUrl, "https://cdn.shopify.com/s/files/1/0269/8041/7600/files/AntiqueBrass-Tile_2048x2048.jpg?v=1685607143");
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Antique Brass offers Willow & Stone's distressed square only as a supplementary patina comparator", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-BRASS");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-BRASS" && /Willow & Stone/.test(item.label));
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Distressed Antique Brass sample square.*Willow & Stone/i);
  assert.match(alternate.relationship, /50×50 mm four-hole sample.*darker olive-brown variation.*qualitative patina scale and texture comparison.*owner-selected A&H target.*not a WINC physical sample/i);
  assert.equal(alternate.sourceUrl, "https://www.willowandstone.co.uk/products/sample-finish-swatches");
  assert.equal(alternate.imageUrl, "https://www.willowandstone.co.uk/cdn/shop/files/Distressed-Antique-Brass-Sample-Square.jpg?v=1714747173");
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("Antique Silver offers a labeled brushed swatch for face and grain context", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-SILVER" && /Elegant Kitchen and Bath/.test(item.label));
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Antique Silver brushed metal swatch.*Elegant Kitchen and Bath/i);
  assert.match(alternate.relationship, /MTL-202-AS Antique Silver metal finish sample.*isolated rectangular brushed face.*not a WINC physical sample/i);
  assert.equal(alternate.sourceUrl, "https://www.lightingjungle.com/elegant-kitchen-and-bath-mtl-202-as-metal-finish-sample-in-antique-silver/");
  assert.equal(alternate.imageUrl, "https://cdn11.bigcommerce.com/s-659cb/images/stencil/1280x1280/products/455358/966429/HwrPCkUZSS__12846.1698652208.jpg?c=2");
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Antique Silver keeps A&H primary and labels Vervloet only for brush and aged-texture context", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-ANTIQUE-SILVER" && /Vervloet/.test(item.label));
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(primary.label, /flat-disc sample.*A&H Brass/i);
  assert.match(primary.relationship, /owner-selected digital appearance target/i);
  assert.equal(primary.sourceUrl, "https://ahbrass.co.uk/products/finish-sample");
  assert.equal(primary.imageUrl, "https://ahbrass.co.uk/cdn/shop/files/antique-silver.jpg?v=17130240084056001660");
  assert.match(alternate.label, /Aged Silver brushed sample.*Vervloet.*brush context/i);
  assert.match(alternate.relationship, /official-manufacturer.*silver-plated brass.*naturally darkens.*satin two-component lacquer.*directional brush and aged-texture context.*Do not use it for overall colour, patina coverage.*not a WINC physical sample/i);
  assert.equal(alternate.sourceUrl, "https://vervloet.com/finishes/aged-silver");
  assert.equal(alternate.imageUrl, "https://vervloet.com/media/pages/finishes/aged-silver/e33ee784ab-1712737136/aged-silver.jpg");
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("Bright Nickel offers a polished response reference with substrate and image limitations", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-BRIGHT-NICKEL");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-BRIGHT-NICKEL");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Polished Bright Nickel.*Lamberts London/i);
  assert.match(alternate.relationship, /nickel on 6082 aluminium.*mirror-like.*dark reflection.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Shiny Light Gold offers a brushing-only close-up with explicit screen-colour limits", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /grain close-up.*Hidayath/i);
  assert.match(alternate.relationship, /screen colours are approximate.*linear-grain comparison only.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Shiny Light Gold offers an isolated manufacturer coupon for broad hue and grain review", () => {
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.label.includes("Franz Viegener"));
  assert.ok(alternate);
  assert.equal(alternate.finishId, "WINC-SHINY-LIGHT-GOLD");
  assert.match(alternate.relationship, /labeled Brushed Gold PVD.*isolated circular coupon.*qualitative digital comparison only.*not a WINC sample/i);
  assert.equal(alternate.sourceUrl, "https://franzviegener.com/finishes");
  assert.equal(alternate.imageUrl, "https://franzviegener.com/assets/Colores/bBG.png");
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
});

test("Shiny Light Gold has a verified Zephra sample comparator while Atomic remains primary", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD" && item.label.includes("Zephra"));
  assert.ok(primary);
  assert.ok(alternate);
  assert.equal(primary.label, "Gold PVD sample · Atomic PVD");
  assert.match(alternate.label, /PVD Brushed Gold 50×40 mm sample.*Zephra/i);
  assert.match(alternate.relationship, /50×40 mm sample.*PVD Brushed Gold on solid stainless steel.*hanging hole.*different vendor coating prevent treating it as a WINC sample.*Atomic PVD as the selected primary/i);
  assert.equal(alternate.sourceUrl, "https://zephra.com.au/products/brushed-gold-colour-sample");
  assert.equal(alternate.imageUrl, "https://zephra.com.au/cdn/shop/files/brushed-gold-colour-sample-zephra-sample-bg-6740070.png?v=1751776094&width=900");
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("Shiny Light Gold offers Rutland Polished Gold for broad face tone while Atomic remains primary", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-SHINY-LIGHT-GOLD" && item.label.includes("Rutland London"));
  assert.ok(primary);
  assert.ok(alternate);
  assert.equal(primary.label, "Gold PVD sample · Atomic PVD");
  assert.equal(primary.sourceUrl, "https://www.atomicpvd.com.au/products/46-4-gold");
  assert.equal(primary.imageUrl, "https://www.atomicpvd.com.au/cdn/shop/files/46-_4Gold.jpg?v=1695591014");
  assert.match(alternate.label, /Polished Gold circular sample.*Rutland London/i);
  assert.match(alternate.relationship, /broad face-tone context only.*not a strong polished-reflection or highlight target, measured colour, WINC process-equivalence evidence, or a WINC physical sample.*images are indicative.*Atomic PVD as the owner-selected primary target/i);
  assert.equal(alternate.sourceUrl, "https://rutlandlondon.co.uk/products/polished-gold-sample");
  assert.equal(alternate.imageUrl, "https://rutlandlondon.co.uk/cdn/shop/files/PolishedGold-Tile_2048x.jpg?v=1685611308");
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("Pearl Nickel offers a clearly limited white-background supplier image as a supplemental target", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-PEARL-NICKEL");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-PEARL-NICKEL");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Pearl Nickel N16.*Forme Olimpia/i);
  assert.match(alternate.relationship, /single Forme N16.*white background.*not a WINC sample.*not a controlled measurement/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Pearl Nickel defaults to Croft's official 6410 product image and finish page", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-PEARL-NICKEL");
  assert.ok(primary);
  assert.match(primary.label, /Pearl Nickel.*Croft 6410 Oval Cabinet Knob/i);
  assert.match(primary.relationship, /Croft identifies product 6410 as Pearl Nickel.*not a WINC sample or controlled optical measurement/i);
  assert.equal(new URL(primary.sourceUrl).hostname, "croft.co.uk");
  assert.equal(new URL(primary.imageUrl).hostname, "croft.co.uk");
  assert.equal(new URL(primary.imageUrl).pathname, "/assets/media/products/6410_s.jpg");
  assert.ok(safeHttpsUrl(primary.sourceUrl));
  assert.ok(safeHttpsUrl(primary.imageUrl));
});

test("new finish-specific online comparators are selectable, attributed and kept separate from owner recipes", () => {
  const expected = [
    ["WINC-SHINY-LIGHT-GOLD", "Classic Gold brushed-brass disc · Oliveri · tone comparison"],
    ["WINC-SHINY-LIGHT-GOLD", "Brilliance Polished Gold disc · Brizo · highlight comparison"],
    ["WINC-GUNMETAL", "Gunmetal PVD sample disc · Oliveri"],
    ["WINC-GUNMETAL", "Gunmetal PVD gloss disc · PVD Technologies · reflection comparison"],
    ["WINC-ROSE-GOLD", "#4 brushed Rose Gold PVD steel sample · Atomic PVD"],
    ["WINC-ANTIQUE-COPPER", "Antique Copper patinated sample disc · Proper Copper Design"],
    ["WINC-ANTIQUE-BRASS", "Dark weathered Antique Brass disc · RARA FORMA"],
    ["WINC-MATT-BLACK", "Jet Black RAL 9005 fine-texture powder-coat steel sample · Hem"],
    ["WINC-MATT-BLACK", "Matte Black powder-coat sample disc · Cedar & Moss"],
  ];

  for (const [finishId, label] of expected) {
    const reference = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === finishId && item.label === label);
    assert.ok(reference, `missing alternate ${label}`);
    assert.ok(reference.relationship.length > 40);
    assert.ok(safeHttpsUrl(reference.imageUrl), `unsafe image URL for ${label}`);
    assert.ok(safeHttpsUrl(reference.sourceUrl), `unsafe source URL for ${label}`);
  }

  const antiqueSilver = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-ANTIQUE-SILVER");
  assert.ok(antiqueSilver);
  assert.equal(antiqueSilver.imageUrl, "https://ahbrass.co.uk/cdn/shop/files/antique-silver.jpg?v=17130240084056001660");
  assert.match(antiqueSilver.relationship, /92\.5% silver plate on polished solid brass.*not a WINC physical sample/i);

  const goldTone = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.label.includes("Oliveri · tone comparison"));
  const goldHighlights = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.label.includes("Brizo · highlight comparison"));
  const gunmetalBrushed = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-GUNMETAL");
  const gunmetalGloss = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.label.includes("Gunmetal PVD gloss disc"));
  const blackPowderCoat = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.label.includes("Cedar & Moss"));
  assert.ok(goldTone && goldHighlights && goldTone.imageUrl !== goldHighlights.imageUrl);
  assert.match(goldTone.relationship, /tone only.*not.*metallic F0/i);
  assert.ok(gunmetalBrushed && gunmetalGloss && gunmetalBrushed.imageUrl !== gunmetalGloss.imageUrl);
  assert.match(gunmetalGloss.relationship, /gloss surface.*do not combine.*brushed/i);
  assert.match(blackPowderCoat.relationship, /dielectric Matt Black.*not metallic reflectance or conductor F0/i);
});

test("Pearl Nickel preserves British Ironmongery's warm multi-item photo as contextual alternate", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-PEARL-NICKEL");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-PEARL-NICKEL" && /British Ironmongery/.test(item.label));
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.relationship, /former primary.*warm wooden surface.*environment reflections dominate.*context only/i);
  assert.match(alternate.relationship, /not a WINC sample or a controlled optical reference/i);
  assert.equal(new URL(alternate.sourceUrl).hostname, "www.britishironmongery.co.uk");
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Matt Black offers a textured RAL 9005 chip as a limited supplemental comparison", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-MATT-BLACK");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-MATT-BLACK");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Textured RAL 9005.*Klos up!/i);
  assert.match(alternate.relationship, /textured Noir 9005C.*aluminium.*fine-texture comparison.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Brushed Nickel offers an isolated, gently textured swatch with finish-variant caveats", () => {
  const primary = CALIBRATION_REFERENCE_SOURCES.find(item => item.finishId === "WINC-BRUSHED-NICKEL");
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-BRUSHED-NICKEL");
  assert.ok(primary);
  assert.ok(alternate);
  assert.match(alternate.label, /Brushed Nickel finish chip.*Future Glass/i);
  assert.match(alternate.relationship, /soft silver tone.*gently textured.*subtle differences.*not a WINC sample/i);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
  assert.ok(safeHttpsUrl(alternate.sourceUrl));
  assert.notEqual(primary.imageUrl, alternate.imageUrl);
});

test("Brushed Nickel offers a separately attributed round PVD sample disc for grain review", () => {
  const alternate = CALIBRATION_REFERENCE_ALTERNATES.find(item => item.finishId === "WINC-BRUSHED-NICKEL" && /Meir/.test(item.label));
  assert.ok(alternate);
  assert.match(alternate.label, /PVD Brushed Nickel sample disc.*Meir/i);
  assert.match(alternate.relationship, /round PVD.*coarse wheel.*brushed lines.*warm metallic sheen/i);
  assert.match(alternate.relationship, /not controlled against WINC.*not a WINC sample or colour standard/i);
  assert.equal(alternate.sourceUrl, "https://www.meirtaps.co.uk/products/finish-sample-brushed-nickel");
  assert.match(alternate.imageUrl, /MD01-PVDBN_Meir_Brushed_Nickel_Round_Finish_Sample-1_1024x1024\.jpg/);
  assert.ok(safeHttpsUrl(alternate.imageUrl));
});

test("online reference image and source links accept HTTPS only", () => {
  assert.equal(safeHttpsUrl("https://reference.example/sample.jpg"), "https://reference.example/sample.jpg");
  assert.equal(safeHttpsUrl("http://reference.example/sample.jpg"), null);
  assert.equal(safeHttpsUrl("javascript:alert(1)"), null);
  assert.equal(safeHttpsUrl("not a url"), null);
});
