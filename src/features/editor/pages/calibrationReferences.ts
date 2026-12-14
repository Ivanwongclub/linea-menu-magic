export interface CalibrationReferenceSource {
  finishId: string;
  label: string;
  relationship: string;
  sourceUrl: string;
  /** Publicly hosted image for the selected finish's digital comparison target. */
  imageUrl: string;
}

/** Public finish examples selected as the owner's digital appearance-match targets for the ten WINC recipes. */
export const CALIBRATION_REFERENCE_SOURCES: CalibrationReferenceSource[] = [
  { finishId: "WINC-SHINY-LIGHT-GOLD", label: "Gold PVD sample · Atomic PVD", relationship: "Brushed gold PVD example; process and substrate differ from WINC.", sourceUrl: "https://www.atomicpvd.com.au/products/46-4-gold", imageUrl: "https://www.atomicpvd.com.au/cdn/shop/files/46-_4Gold.jpg?v=1695591014" },
  { finishId: "WINC-BRIGHT-NICKEL", label: "Bright nickel · Fiona McDonald", relationship: "Bright nickel appearance example; hand-finished sample, not WINC plating.", sourceUrl: "https://www.fionamcdonald.com/metal-finishes", imageUrl: "https://images.squarespace-cdn.com/content/v1/646257fa7d445237e0d45f93/95979b14-3f16-463d-85a9-7d540a09ade8/Bright%2BNickel_Fiona%2BMcDonald.jpg" },
  { finishId: "WINC-GUNMETAL", label: "Gunmetal PVD sample · PVD Technologies", relationship: "Gunmetal PVD example; coating stack and substrate differ from WINC.", sourceUrl: "https://www.rivestimentiinpvd.it/surfaces-pvd-coating-finishing/?lang=en", imageUrl: "https://www.rivestimentiinpvd.it/wp-content/uploads/2019/07/PVD-GunMetal-cod-48-graffiato.jpg" },
  { finishId: "WINC-ROSE-GOLD", label: "Brushed rose gold · Ma Salle de Bain", relationship: "Third-party rose-gold PVD appearance target; vendor process and substrate are not verified against WINC. Supplier calls the pictured circular sample image illustrative/non-contractual and says the supplied sample is rounded rectangular; use only for broad hue and radial-brush comparison.", sourceUrl: "https://www.masalledebain.com/shop/yc-echanti-rg-echantillon-chatelet-dore-rose-brosse-320631", imageUrl: "https://cdn1.masalledebain.com/web/image/product.image/109746/image_1920/" },
  { finishId: "WINC-ANTIQUE-BRASS", label: "Brushed Antique Brass sample · A&H Brass", relationship: "A&H describes Brushed Antique Brass as a hand-finished brushed process on solid brass with oxidation and light hand-burnishing, then clear lacquer; finish samples are usually 50 mm round discs. This is the owner-selected online appearance target for the Lab, but A&H's process, substrate and colour are not WINC measurements or a WINC factory sample.", sourceUrl: "https://ahbrass.co.uk/products/finish-sample", imageUrl: "https://ahbrass.co.uk/cdn/shop/files/brushed-antique-brass_400x.jpg?v=1201931445627000779" },
  { finishId: "WINC-ANTIQUE-COPPER", label: "Antique Copper isolated sheet sample · Metal Offcuts", relationship: "Owner-designated digital appearance target for broad antique-copper tone and patina distribution. Metal Offcuts identifies this as a pre-patinated antique copper example with darker aged tones; the full circular sample is easier to compare with the Lab disc than a tight edge detail. Its substrate, finish process, lighting and image capture are not controlled against WINC, and it is not a physical WINC sample.", sourceUrl: "https://metaloffcuts.co.uk/metal-finish-visual-guide/", imageUrl: "https://metaloffcuts.co.uk/wp-content/uploads/2025/03/Antique-Copper-1.png" },
  { finishId: "WINC-ANTIQUE-SILVER", label: "Antique Silver flat-disc sample · A&H Brass", relationship: "A&H describes its usually 50 mm flat sample as 92.5% silver plate on polished solid brass, oxidized and lightly hand-burnished, with lacquer. Its substrate, process and tone differ from WINC; this third-party image is the owner-selected digital appearance target, not a WINC physical sample or measured colour standard.", sourceUrl: "https://ahbrass.co.uk/products/finish-sample", imageUrl: "https://ahbrass.co.uk/cdn/shop/files/antique-silver.jpg?v=17130240084056001660" },
  { finishId: "WINC-BRUSHED-NICKEL", label: "Brushed nickel sample · Cisal", relationship: "Brushed nickel product finish example; coating stack and substrate may differ.", sourceUrl: "https://en.cisal.it/quad-handshower-shower-ds014180", imageUrl: "https://en.cisal.it/source_data/ecom-material-data/txl/2f__PNG_1998C5A7CF9EDEE3.png" },
  { finishId: "WINC-MATT-BLACK", label: "Matte black sample · Watermark Designs", relationship: "Matte black hardware sample; coating chemistry and substrate differ from WINC.", sourceUrl: "https://watermark-designs.com/finishes", imageUrl: "https://watermarkdesigns.nyc3.cdn.digitaloceanspaces.com/general-images/MB.jpg" },
  { finishId: "WINC-PEARL-NICKEL", label: "Pearl Nickel · Croft 6410 Oval Cabinet Knob", relationship: "Croft identifies product 6410 as Pearl Nickel and lists 32 mm and 38 mm sizes. Its official finish guide describes PRL as dull matte nickel plating over brass with a hint of yellow pearls; this supports a soft, subtly warm nickel comparison, not strong angle-dependent iridescence. The isolated light-background product image is useful for broad hue and soft-sheen comparison, but geometry, process, lighting and capture differ from WINC; it is not a WINC sample or controlled optical measurement.", sourceUrl: "https://croft.co.uk/products/oval-cabinet-knob", imageUrl: "https://croft.co.uk/assets/media/products/6410_s.jpg" },
];

/** Additional public digital comparisons that add finish-specific context without replacing a finish's selected primary target. */
export const CALIBRATION_REFERENCE_ALTERNATES: CalibrationReferenceSource[] = [
  {
    finishId: "WINC-ROSE-GOLD",
    label: "Brushed Rose Gold disc · Verotti",
    relationship: "Supplementary third-party digital comparison: Verotti labels this finish Brushed Rose Gold (BRG). The isolated circular sample shows a warm rose-copper hue and vertical linear brushing, useful for broad tone and grain review. It differs from the primary Ma Salle image's radial brushing; substrate, coating process, dimensions, lighting and capture are not verified against WINC. It is not a WINC sample or a measured colour standard.",
    sourceUrl: "https://verotti.com/products/brushed-rose-gold-brg",
    imageUrl: "https://verotti.com/cdn/shop/files/0015_Red-Copper.png?v=1745892548&width=2048",
  },
  {
    finishId: "WINC-ROSE-GOLD",
    label: "Roseè PVD radial-brushed disc · Radomonte",
    relationship: "Supplementary manufacturer digital comparison: Radomonte labels this image PVD brushed Roseè and shows a 393×393 face-on circular sample with a visible radial-brushed center and concentric raised rings. Use it to compare radial grain and finish character only; the rings, central highlight, lighting, substrate and coating are specific to Radomonte and are not a WINC sample or a measured WINC colour standard. The existing Ma Salle reference remains the primary target.",
    sourceUrl: "https://www.radomonte.it/en/brand/finishes-tapware-steel",
    imageUrl: "https://www.radomonte.it/img/public/FINITURE_PVD_393x393_Rosee.png",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Antique Brass AB isolated round coupon · Classic Brass",
    relationship: "Supplementary third-party comparison: Classic Brass identifies AB as Antique Brass and describes hand-polishing, custom oxidation, finishing-wheel highlights and clear acrylic lacquer. This isolated top view clearly shows the face and dark perimeter, but the raised rim adds a geometry-driven dark ring that the flat Lab disc does not have. The image is from Classic Brass, not a photographed WINC sample.",
    sourceUrl: "https://classicbrass.com/finishes/",
    imageUrl: "https://classicbrass.com/wp-content/uploads/2025/02/Antique-Brass-AB-Top-View.jpg",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Antique Brass round sample · Rutland London · tone and brush context",
    relationship: "Optional supplementary third-party digital comparator: Rutland describes this hand-finished Hampshire sample as a living finish that ages and patinates. The face-on round sample is useful only for broad face tone and fine brushed texture. Its image is indicative; lighting, finish process and substrate are not controlled against WINC. Do not use it to estimate oxide coverage or morphology, measured colour, process equivalence, or claim a WINC match. It is not a WINC physical sample.",
    sourceUrl: "https://rutlandlondon.co.uk/products/antique-brass-sample",
    imageUrl: "https://cdn.shopify.com/s/files/1/0269/8041/7600/files/AntiqueBrass-Tile_2048x2048.jpg?v=1685607143",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Antique Brass flat sample tile · Casson Hardware",
    relationship: "Supplementary supplier digital comparison: Casson labels this a flat Antique Brass sample tile. The image shows a smooth, even brown-gold face with fine horizontal brushing and little visible dark oxidation; use it for broad tone and linear-grain comparison, not as the patina target. Supplier process, substrate, lighting and capture differ from WINC and the owner-selected A&H reference; it is not a WINC physical sample or a measured colour standard.",
    sourceUrl: "https://cassonhardware.com/products/cbh-finish-sample?variant=40652288000154",
    imageUrl: "https://cassonhardware.com/cdn/shop/files/Charlie-Finish-Sample-Finish-Samples-casson_hardware-11_1200x.png?v=1773878081",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Antique Brass arch swatch · Arlowe Hardware",
    relationship: "Supplementary manufacturer digital comparator: Arlowe identifies this as an Antique Brass swatch and describes its swatch tiles as solid brass with the same hand-applied coating used on its products; the finish is electroplated to preserve patina. The 1200×1200 image shows a dark warm-brown arch tile with visible vertical brushing and subtle broad tone variation. Use for broad tone and grain context only; image lighting, substrate/process relative to WINC, small swatch-in-frame scale, and lack of clear patina detail prevent treating it as an oxidation-distribution or measured colour target. It is not a WINC physical sample.",
    sourceUrl: "https://arlowehardware.com/product/finish-swatch/",
    imageUrl: "https://arlowehardware.com/wp-content/uploads/2026/03/arlowe-finish-swatch-antique-brass.webp",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Mottled Brass patina panel · Chroma Sparks",
    relationship: "Supplementary visual texture comparator: Chroma Sparks describes a rich warm brass patina with softly mottled tone variation, individually handcrafted panels and a hand-waxed finish. Its 1500×1500 image shows broad fine-scale gold/brown mottling and diffuse surface variation. Use only as a qualitative patina morphology/scale reference; its named finish, process, substrate, lighting and image capture differ from the owner-selected A&H Antique Brass target and WINC. It is not a WINC physical sample or a measured colour standard.",
    sourceUrl: "https://chromasparks.com/agedbrass-dark",
    imageUrl: "https://images.squarespace-cdn.com/content/v1/5d8f2a13b91206616daabed1/8b06111d-66ce-49e8-9ea8-f4c0030c54ef/MottledBrass_WebsiteFinishes_2026_01.jpg",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Distressed Antique Brass sample square · Willow & Stone",
    relationship: "Supplementary manufacturer digital comparator: Willow & Stone labels this 50×50 mm four-hole sample Distressed Antique Brass and identifies its hardware as made at a UK foundry. The isolated square shows darker olive-brown variation with fine distressed surface marks, making it useful for qualitative patina scale and texture comparison. Its square geometry, vendor finish process, substrate, lighting and image capture differ from the owner-selected A&H target and WINC; it is not a WINC physical sample or measured colour standard.",
    sourceUrl: "https://www.willowandstone.co.uk/products/sample-finish-swatches",
    imageUrl: "https://www.willowandstone.co.uk/cdn/shop/files/Distressed-Antique-Brass-Sample-Square.jpg?v=1714747173",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Antique brass electro-oxide sample · Valley City Plating",
    relationship: "Supplementary third-party example of brass plating, electro-oxide, hand highlights and lacquer. Its multi-piece image and process differ from WINC; use for broad finish context rather than isolated disc grain or a physical WINC match.",
    sourceUrl: "https://valleycityplating.com/plating-finishes/",
    imageUrl: "https://valleycityplating.com/wp-content/uploads/2019/06/Antique-Brass.jpg",
  },
  {
    finishId: "WINC-ANTIQUE-COPPER",
    label: "Antique Copper patina edge detail · A&H Brass",
    relationship: "Supplementary third-party macro detail: A&H describes pure copper plating over satin-finished brass, hand distressed and lacquered, and says samples are usually 50 mm flat discs; however, this linked image is a tight crop of an edge with dark bands, not a full-disc view. Use only to compare local patina/burnished contrast at macro scale, not whole-disc tone or geometry. Supplier chemistry, substrate and finish differ from WINC; it is not a WINC sample or colour standard.",
    sourceUrl: "https://ahbrass.co.uk/products/finish-sample",
    imageUrl: "https://ahbrass.co.uk/cdn/shop/files/antique-copper.jpg?v=14361632507052705279",
  },
  {
    finishId: "WINC-ANTIQUE-COPPER",
    label: "Antique Copper electro-oxide sample · Valley City Plating",
    relationship: "Supplementary third-party comparison: Valley City describes copper plating, electro-oxide, hand highlights and lacquer. Its multi-piece image and process differ from WINC; use for general finish context, not the isolated whole-disc appearance target.",
    sourceUrl: "https://valleycityplating.com/plating-finishes/",
    imageUrl: "https://valleycityplating.com/wp-content/uploads/2019/06/Antique-Copper-1.jpg",
  },
  {
    finishId: "WINC-BRIGHT-NICKEL",
    label: "Polished Bright Nickel plaque · Lamberts London",
    relationship: "Supplementary third-party nickel-plating comparison: Lamberts describes this plaque as nickel on 6082 aluminium and calls the polished option smooth and mirror-like, with a silver-white colour and golden undertone. The 250×250 thumbnail includes a strong dark reflection and is useful for broad polished-response comparison only; substrate, lighting and image rendering differ from WINC, and it is not a WINC sample or colour standard.",
    sourceUrl: "https://lambertslondon.com/the-vault/vault-collection/nickel-collection/decoplate-bright-nickel/",
    imageUrl: "https://lambertslondon.com/wp-content/uploads/2022/05/Sample-Polish-Bright-Nickel-250x250.png",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "Brushed gold grain close-up · Hidayath",
    relationship: "Supplementary third-party digital image: the supplier identifies brushed gold PVD over hairline stainless steel and warns that screen colours are approximate. This tight crop is useful for linear-grain comparison only; do not use it as an accurate hue or reflectance target, and it is not a WINC sample.",
    sourceUrl: "https://saudihidayath.com/finishes/brushed-gold-pvd",
    imageUrl: "https://saudihidayath.com/_next/image?dpl=dpl_GfAGkFbMZPCfVppQS94E3qh45uq3&q=75&url=%2Fapi%2Fmedia%2Ffile%2Fswatch-brushed-gold-pvd.jpg&w=3840",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "Brushed Gold PVD swatch · Franz Viegener",
    relationship: "Supplementary third-party manufacturer swatch labeled Brushed Gold PVD. Its isolated circular coupon makes broad gold tone and vertical linear grain easier to inspect than a close-up crop; the warmer, stronger yellow appearance and unknown image lighting/substrate/process may differ from WINC. Use for qualitative digital comparison only, not a WINC sample or colorimetric standard.",
    sourceUrl: "https://franzviegener.com/finishes",
    imageUrl: "https://franzviegener.com/assets/Colores/bBG.png",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "PVD Brushed Gold 50×40 mm sample · Zephra",
    relationship: "Supplementary manufacturer digital comparator: Zephra identifies this 50×40 mm sample as PVD Brushed Gold on solid stainless steel. Its face-on image clearly shows a warm champagne-gold tone and vertical linear grain; the hanging hole, rectangular geometry, unknown capture lighting and different vendor coating prevent treating it as a WINC sample or measured WINC colour standard. Keep Atomic PVD as the selected primary target.",
    sourceUrl: "https://zephra.com.au/products/brushed-gold-colour-sample",
    imageUrl: "https://zephra.com.au/cdn/shop/files/brushed-gold-colour-sample-zephra-sample-bg-6740070.png?v=1751776094&width=900",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "Polished Gold circular sample · Rutland London",
    relationship: "Optional supplementary third-party digital comparator for broad face-tone context only. The diffuse, high-key image is not a strong polished-reflection or highlight target, measured colour, WINC process-equivalence evidence, or a WINC physical sample. Rutland says the sample is hand-finished in Hampshire and warns that finish images are indicative and vary with monitor settings and hand finishing. Keep Atomic PVD as the owner-selected primary target.",
    sourceUrl: "https://rutlandlondon.co.uk/products/polished-gold-sample",
    imageUrl: "https://rutlandlondon.co.uk/cdn/shop/files/PolishedGold-Tile_2048x.jpg?v=1685611308",
  },
  {
    finishId: "WINC-ANTIQUE-SILVER",
    label: "Antique Silver engraved round finish · P.E. Guerin",
    relationship: "Supplementary third-party image: P.E. Guerin describes polished solid brass, silver plating and hand-applied black patina. This pictured coin-like sample has an engraved logo and decorative border, so it is useful for finish context but less suitable than an isolated flat disc for judging unpatterned material colour and reflectance. P.E. Guerin process and substrate differ from WINC; not a WINC sample.",
    sourceUrl: "https://peguerin.com/finishes.php",
    imageUrl: "https://peguerin.com/finishes/23_AntiqueSilver.jpg",
  },
  {
    finishId: "WINC-ANTIQUE-SILVER",
    label: "Antique Silver brushed metal swatch · Elegant Kitchen and Bath",
    relationship: "Supplementary retailer image of the MTL-202-AS Antique Silver metal finish sample. Its isolated rectangular brushed face is more useful for broad colour and grain comparison than the primary formed-hardware crop; the sample's angled presentation, dark backing, unverified finish process and substrate, and uncontrolled lighting limit reflectance conclusions. It is not a WINC physical sample or measured colour standard.",
    sourceUrl: "https://www.lightingjungle.com/elegant-kitchen-and-bath-mtl-202-as-metal-finish-sample-in-antique-silver/",
    imageUrl: "https://cdn11.bigcommerce.com/s-659cb/images/stencil/1280x1280/products/455358/966429/HwrPCkUZSS__12846.1698652208.jpg?c=2",
  },
  {
    finishId: "WINC-ANTIQUE-SILVER",
    label: "Aged Silver brushed sample · Vervloet · brush context",
    relationship: "Supplementary official-manufacturer digital comparator: Vervloet identifies Aged Silver as brushed silver-plated brass that naturally darkens at texture and imperfections, protected by satin two-component lacquer. The vertically brushed sample on dark textured backing is useful only for directional brush and aged-texture context; the dark backing, framing, lighting, vendor process and substrate differ from WINC. Do not use it for overall colour, patina coverage, or WINC process/match claims. It is not a WINC physical sample.",
    sourceUrl: "https://vervloet.com/finishes/aged-silver",
    imageUrl: "https://vervloet.com/media/pages/finishes/aged-silver/e33ee784ab-1712737136/aged-silver.jpg",
  },
  {
    finishId: "WINC-PEARL-NICKEL",
    label: "Pearl Nickel N16 hardware · Forme Olimpia",
    relationship: "Supplementary third-party digital target: a single Forme N16 pearlescent-nickel handle on a white background. Its cleaner framing supports broad hue and soft-highlight comparison; this is a different product's retail image, not a WINC sample and not a controlled measurement of pearlescent response.",
    sourceUrl: "https://center-doors.com.ua/en/forme-olimpia-280q-n16-nikel-perlamutoviy",
    imageUrl: "https://center-doors.com.ua/storage/44807/conversions/01K414WMTDYKR6X5GY8WPVRVT0-primax2.webp",
  },
  {
    finishId: "WINC-PEARL-NICKEL",
    label: "Pearl Nickel hardware on wood · British Ironmongery",
    relationship: "Supplementary third-party contextual image retained from the former primary: the product page identifies Pearl Nickel hardware, but the group shot uses a warm wooden surface and mixed hardware views, so environment reflections dominate and individual finish appearance is hard to assess. Keep as context only; it is not a WINC sample or a controlled optical reference.",
    sourceUrl: "https://www.britishironmongery.co.uk/finishes/pearl-nickel/1355.htm",
    imageUrl: "https://www.britishironmongery.co.uk/media/s_finishes/s_finishes1355aA.jpg",
  },
  {
    finishId: "WINC-MATT-BLACK",
    label: "Textured RAL 9005 black swatch · Klos up!",
    relationship: "Supplementary third-party digital appearance reference: Klos up! identifies this as its textured Noir 9005C finish on an aluminium fence slat. The isolated circular chip is useful for broad black tone and fine-texture comparison; product coating, substrate, lighting and capture differ from WINC, and it is not a WINC sample or colorimetric target.",
    sourceUrl: "https://www.klosup.fr/produit/lame-pleine-150-x-1455-mm-noir-9005c",
    imageUrl: "https://api.klosup.fr/api/v1/media/img/shares/VISUELS%20TECHNIQUES/PASTILLE%20COLORIS%20RAL/9005_Noir.jpg",
  },
  {
    finishId: "WINC-BRUSHED-NICKEL",
    label: "Brushed Nickel finish chip · Future Glass",
    relationship: "Supplementary third-party digital reference: Future Glass describes a soft silver tone with a gently textured brushed-nickel surface and notes subtle differences between its mirror-frame and shower-hardware sample variants. The isolated swatch is useful for broad hue and fine-grain comparison only; its finish stack, substrate, lighting and capture are not controlled against WINC, and it is not a WINC sample or colorimetric standard.",
    sourceUrl: "https://www.futureglass.com.au/products/colour-sample-brushed-nickel",
    imageUrl: "https://www.futureglass.com.au/cdn/shop/files/SWATCHES_0002_BN.jpg?v=1748996539",
  },
  {
    finishId: "WINC-BRUSHED-NICKEL",
    label: "PVD Brushed Nickel sample disc · Meir",
    relationship: "Supplementary third-party digital reference: Meir describes its round PVD Brushed Nickel sample as polished with a coarse wheel to create brushed lines and a naturally warm metallic sheen. The isolated disc is useful for face-grain and broad reflectance review; Meir's finish, substrate, lighting and capture are not controlled against WINC, and this is not a WINC sample or colour standard.",
    sourceUrl: "https://www.meirtaps.co.uk/products/finish-sample-brushed-nickel",
    imageUrl: "https://www.meirtaps.co.uk/cdn/shop/products/MD01-PVDBN_Meir_Brushed_Nickel_Round_Finish_Sample-1_1024x1024.jpg?v=1633410106",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "Classic Gold brushed-brass disc · Oliveri · tone comparison",
    relationship: "Supplementary digital tone comparator: Oliveri identifies a 50 mm disc as electrophoretic-painted Classic Gold on brushed brass with a fingerprint-resistant coating, and describes it as softer than its Bright Gold and Brushed Gold. Use for broad light-gold tone only; the paint-over-brass stack and brushing differ from WINC's metallic conductor recipe, so do not use this image to tune metallic F0 or polished highlights. It is not a WINC physical sample.",
    sourceUrl: "https://www.oliveri.com.au/products/material-colour-sample-brass/",
    imageUrl: "https://oliveri.com.au/assets/Uploads/ACMS09-CG__FitWzE0NDEsMTQ0MV0.png",
  },
  {
    finishId: "WINC-SHINY-LIGHT-GOLD",
    label: "Brilliance Polished Gold disc · Brizo · highlight comparison",
    relationship: "Supplementary polished-metal response comparator. Brizo labels this Brilliance Polished Gold; it appears richer and more saturated than WINC's light-gold reference colour. Use only to review broad polished highlight shape, not the WINC color or a factory match. Coating, substrate, lighting and capture differ; it is not a WINC physical sample.",
    sourceUrl: "https://www.brizo.com/invari-intro",
    imageUrl: "https://www.brizo.com/sites/brizo/files/2020-04/PolishedGold_PG%5B2%5D.jpg",
  },
  {
    finishId: "WINC-GUNMETAL",
    label: "Gunmetal PVD sample disc · Oliveri",
    relationship: "Supplementary digital comparator: Oliveri identifies a 50 mm Gunmetal PVD finish on brushed stainless steel. Its near-face-on high-resolution disc is useful for broad dark cool-grey tone and shape; embossing, substrate, coating stack, lighting and capture differ from WINC, and it does not replace the PVD Technologies brushed-scratch reference. It is not a WINC physical sample.",
    sourceUrl: "https://www.oliveri.com.au/products/material-colour-sample-stainless-steel/",
    imageUrl: "https://oliveri.com.au/assets/Uploads/ACMS03-GM__FitWzE0NDEsMTQ0MV0.png",
  },
  {
    finishId: "WINC-GUNMETAL",
    label: "Gunmetal PVD gloss disc · PVD Technologies · reflection comparison",
    relationship: "Same supplier and product series as the selected brushed Gunmetal target, but the lucido image shows a gloss surface. Compare broad reflection character only; do not combine its gloss response with the brushed image or treat the supplier's photograph as a measured WINC standard.",
    sourceUrl: "https://www.rivestimentiinpvd.it/surfaces-pvd-coating-finishing/?lang=en",
    imageUrl: "https://www.rivestimentiinpvd.it/wp-content/uploads/2019/07/PVD-GunMetal-cod-48-lucido.jpg",
  },
  {
    finishId: "WINC-ROSE-GOLD",
    label: "#4 brushed Rose Gold PVD steel sample · Atomic PVD",
    relationship: "Supplementary digital reference: Atomic identifies a 50×50×1.2 mm PVD sample on #4-brushed stainless steel. Its flat, high-resolution face is useful for fine linear-brushing and broad Rose Gold tone, but its grain is linear rather than the radial appearance of the owner-selected Châtelet image, whose circular sample is explicitly illustrative. Keep the two references separate; neither is a WINC physical sample.",
    sourceUrl: "https://www.atomicpvd.com.au/products/50-4-rose-gold?variant=49459209273653",
    imageUrl: "https://www.atomicpvd.com.au/cdn/shop/files/50-_4RoseGold.jpg?v=1695674685&width=1456",
  },
  {
    finishId: "WINC-ANTIQUE-COPPER",
    label: "Antique Copper patinated sample disc · Proper Copper Design",
    relationship: "Supplementary digital appearance reference: a high-resolution round sample with a warm red-brown body and softer dispersed aged variation. It helps compare broad tone and patch distribution alongside the owner-selected Metal Offcuts image; the supplier does not fully document the patina chemistry or exact substrate, so it does not establish WINC process or measured color. It is not a WINC physical sample.",
    sourceUrl: "https://propercopperdesign.com/pages/antique-copper-and-brass",
    imageUrl: "https://propercopperdesign.com/cdn/shop/files/antique_copper_2000x.webp?v=1745510140",
  },
  {
    finishId: "WINC-ANTIQUE-BRASS",
    label: "Dark weathered Antique Brass disc · RARA FORMA",
    relationship: "Supplementary contrast-only reference: RARA FORMA describes a dark brown, weathered, hand-burnished brass with an unlacquered, hand-waxed living surface. The face-on image helps distinguish a deliberately dark aged appearance from pale, cloudy patina, but its process differs from the selected A&H target and must not be blended into it. It is not a WINC physical sample.",
    sourceUrl: "https://raraforma.com/products/antique-brass",
    imageUrl: "https://raraforma.com/cdn/shop/files/rara-forma-finishes-antique-brass-003.jpg?v=1768843933&width=1946",
  },
  {
    finishId: "WINC-MATT-BLACK",
    label: "Jet Black RAL 9005 fine-texture powder-coat steel sample · Hem",
    relationship: "Supplementary digital comparator for the dielectric Matt Black recipe: Hem identifies a matte, fine-texture RAL 9005 powder-coated steel sample. Use it for broad black tone and coating texture; powder coat is not a metallic conductor layer and provides no metal F0 reference. The sample's physical dimensions and exact capture lighting are not documented; it is not a WINC physical sample.",
    sourceUrl: "https://hem.com/en-us/samples/metals/powder-coated-steel-fine-texture/60016",
    imageUrl: "https://images.ctfassets.net/v1z1ea1ae17v/att1cvmK9qFn5jEKI/1753b981b76532cfad48af3a51db3124/14192_3d57c174-531f-4808-8a0a-d3c47f0877d8_1024x1024-jpg-v-1572340711.jpeg?fl=progressive&fm=jpg&h=682&q=80&w=1024",
  },
  {
    finishId: "WINC-MATT-BLACK",
    label: "Matte Black powder-coat sample disc · Cedar & Moss",
    relationship: "Supplementary digital comparator for the dielectric Matt Black recipe: Cedar & Moss describes a warm, velvety matte black powder coat and shows an isolated circular sample. Use it for broad matte coating appearance, not metallic reflectance or conductor F0. Its coating, substrate, lighting and capture differ from WINC; it is not a WINC physical sample.",
    sourceUrl: "https://cedarandmoss.com/products/matte-black-sample",
    imageUrl: "https://cedarandmoss.com/cdn/shop/files/FinishSampleMatteBlack.s.jpg?v=1740077092&width=1500",
  },
];

export function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
