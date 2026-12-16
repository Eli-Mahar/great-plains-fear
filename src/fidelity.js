// Site fidelity (1.19.0): predators that hold a den, burrow, shelter, nest or territory core keep it. Each listed species gets a site
// at its spawn point; wherever the sim would re-anchor its home where it stands (after a hunt, a meal, hiding, drinking), it re-anchors
// at the site instead once it is farther than r metres from it, so it works back toward its range (sim.js settle()).
// r = the radius of the measured site-centred core or typical distance from the site in the modelled season (RESEARCH §21).
// Species without a measured number are not listed (they keep the pre-1.19 rule: home = where they stand).
// Pure data; no imports. `tight` is the sensitivity bracket used by tools/experiments.

const COYOTE = { r: 677, tight: 411, cite: 'resident 50% core 1.44 km2 and weekly core 0.53 km2 in the pup season (Chamberlain et al. 2021 Ecol Evol doi:10.1002/ece3.7777, full text, Georgia; Ohio core 0.9 km2, Franckowiak 2019); r = sqrt(A/pi)' };
export const SITE_FIDELITY = Object.freeze({
  plains: {
    coyote: COYOTE,
    'swift-fox': { r: 944, tight: 320, cite: 'den-centred day range 2.8 km2; typical location 0.32 km from the den (Schauster, Gese & Kitchen 2002 Can J Zool, SE Colorado; secondary)' },
    'prairie-rattlesnake': { r: 293, tight: 109, cite: 'western rattlesnake 50% AKDE core 27.0 ha, n = 139 (Howarth et al. 2025 Mov Ecol, full text, sister taxon); Alberta 95% MCP 3.7 ha (thesis, secondary)' },
  },
  savanna: {}, // jackal, honey badger and the eagles range wider than the frame; puff adder and the smaller raptors: no measured number
  reef: {
    'nassau-grouper': { r: 187, cite: 'core 50% UD 0.11 km2, n = 14 residents, non-spawning (Tuohy et al. 2023 Front Mar Sci doi:10.3389/fmars.2023.1206070, full text)' },
    'great-barracuda': { r: 218, tight: 178, cite: '50% KUD and DBBMM core 0.1-0.2 km2, n = 32 (Becker et al. 2016 MEPS doi:10.3354/meps11962, full text)' },
    'green-moray': { r: 136, tight: 100, cite: '95% KUD 5.8 ha, n = 13, mangrove bays (Monaco et al. 2021 Environ Biol Fish doi:10.1007/s10641-021-01137-0, full text); tight = shelter forays 90-115 m (secondary)' },
  },
  amazon: {}, // ocelot and the forest raptors: no measured number at this scale; harpy eagle ranges wider than the frame
  arctic: {}, // arctic fox territory radius 1.6-2.0 km and wolf, gyrfalcon range wider than the frame; ermine, owls, jaegers: no number
  river: {}, // pike and bass: no open-access river summer range (Kobler 2008 not obtained); birds range wider than the frame
  desert: {
    'desert-coyote': COYOTE,
    'kit-fox': { r: 798, tight: 226, cite: 'denning range 2.0 km2 (Mojave) and urban 50% core 0.16 km2 (compiled sources, secondary)' },
    'western-diamondback': { r: 291, tight: 117, cite: 'pooled 95% UD 26.7 ha and 50% UD 4.3 ha, 18 males + 17 females (Schuett et al. 2019 Sci Rep doi:10.1038/s41598-019-52957-1, full text, W Texas)' },
    'greater-roadrunner': { r: 370, tight: 195, cite: 'MCP 43.0 ha, 50% core 11.9 ha (Montalvo, Ransom & Lopez 2014 West N Am Nat doi:10.3398/064.074.0205, abstract)' },
  },
  mangrove: {
    rakali: { r: 138, tight: 80, cite: 'home ranges two to ten hectares (WA DBCA fauna profile, secondary; low confidence)' },
  },
  topend: {
    'feral-cat': { r: 1250, cite: 'home ranges typically two to three kilometres across, 375-1104 ha in Table 1 (McGregor et al. 2016 Sci Rep doi:10.1038/srep22559, full text); wider than the 2 km frame, so the tether is loose' },
  },
});

/** { speciesId: r } for a biome; `which` = 'r' (default) or 'tight'. */
export function fidelityRadii(biome, which = 'r') {
  const t = SITE_FIDELITY[biome] || {};
  const out = {};
  for (const [id, e] of Object.entries(t)) out[id] = which === 'tight' && e.tight !== undefined ? e.tight : e.r;
  return out;
}
