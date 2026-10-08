// how each plant in the catalogue is drawn on the My plants page: its shape, leaf, colour and flower, and its grown size in metres
export type Shape = 'tussock' | 'strap' | 'clump' | 'mat' | 'climber' | 'shrub' | 'tall'
export type Leaf = 'needle' | 'round' | 'lance' | 'cut' | 'succulent' | 'grass' | 'strap'
export type LeafColour = 'green' | 'dark' | 'grey' | 'silver' | 'blue'
export type FlowerShape = 'daisy' | 'pea' | 'bell' | 'ball' | 'spike' | 'plume' | 'star'
export type FlowerColour = 'purple' | 'blue' | 'yellow' | 'white' | 'cream' | 'pink' | 'red'

export interface Look {
  shape: Shape
  leaf: Leaf
  colour: LeafColour
  flower: [FlowerShape, FlowerColour] | null
  height: number
  spread: number
}

type Row = [Shape, Leaf, LeafColour, FlowerShape | null, FlowerColour | null, number, number]

// sizes are the upper figures of the catalogue's mature size; the shape, leaf and flower follow the species
const ROWS: Record<string, Row> = {
  'acacia-acinacea': ['shrub', 'lance', 'green', 'ball', 'yellow', 2.5, 3],
  'acacia-paradoxa': ['tall', 'lance', 'dark', 'ball', 'yellow', 4, 4],
  'acacia-verticillata': ['tall', 'needle', 'dark', 'spike', 'yellow', 4, 4],
  'acaena-novae-zelandiae': ['mat', 'cut', 'green', 'ball', 'red', 0.1, 2],
  'ajuga-australis': ['clump', 'round', 'dark', 'spike', 'purple', 0.35, 0.4],
  'aotus-ericoides': ['shrub', 'needle', 'green', 'pea', 'yellow', 1, 1],
  'arthropodium-strictum': ['strap', 'strap', 'green', 'star', 'purple', 0.6, 0.4],
  'atriplex-semibaccata': ['mat', 'round', 'grey', 'ball', 'red', 0.2, 1.5],
  'billardiera-mutabilis': ['climber', 'lance', 'green', 'bell', 'cream', 2, 1],
  'bossiaea-cinerea': ['shrub', 'round', 'grey', 'pea', 'yellow', 1.5, 1.5],
  'bossiaea-prostrata': ['mat', 'round', 'green', 'pea', 'yellow', 0.15, 1.5],
  'brachyscome-multifida': ['clump', 'cut', 'green', 'daisy', 'purple', 0.3, 0.8],
  'brachyscome-paludicola': ['clump', 'lance', 'green', 'daisy', 'white', 0.4, 0.3],
  'bulbine-bulbosa': ['strap', 'succulent', 'green', 'spike', 'yellow', 0.4, 0.3],
  'burchardia-umbellata': ['strap', 'grass', 'green', 'star', 'white', 0.5, 0.15],
  'calocephalus-citreus': ['clump', 'needle', 'silver', 'ball', 'yellow', 0.4, 0.6],
  'carex-appressa': ['tussock', 'grass', 'green', 'plume', 'cream', 1, 0.8],
  'carex-inversa': ['tussock', 'grass', 'green', 'plume', 'cream', 0.4, 0.5],
  'carex-tereticaulis': ['tussock', 'grass', 'dark', 'plume', 'cream', 1, 0.8],
  'carpobrotus-modestus': ['mat', 'succulent', 'green', 'daisy', 'purple', 0.15, 2],
  'cassinia-aculeata': ['shrub', 'needle', 'green', 'ball', 'white', 3, 1.5],
  'chrysocephalum-apiculatum': ['clump', 'lance', 'grey', 'ball', 'yellow', 0.3, 0.7],
  'chrysocephalum-semipapposum': ['clump', 'lance', 'grey', 'ball', 'yellow', 0.7, 1.5],
  'clematis-microphylla': ['climber', 'cut', 'green', 'star', 'cream', 3, 1],
  'coronidium-scorpioides': ['clump', 'lance', 'green', 'daisy', 'yellow', 0.3, 0.3],
  'correa-alba': ['shrub', 'round', 'grey', 'star', 'white', 1.5, 2],
  'correa-glabra': ['shrub', 'round', 'green', 'bell', 'cream', 2, 2],
  'correa-reflexa': ['shrub', 'round', 'green', 'bell', 'red', 1.5, 1.5],
  'craspedia-paludicola': ['strap', 'lance', 'green', 'ball', 'yellow', 0.6, 0.3],
  'daviesia-latifolia': ['tall', 'lance', 'green', 'pea', 'yellow', 2.5, 1.5],
  'daviesia-leptophylla': ['shrub', 'needle', 'green', 'pea', 'yellow', 1.5, 1.5],
  'dianella-longifolia': ['strap', 'strap', 'green', 'star', 'blue', 0.6, 0.5],
  'dianella-revoluta': ['strap', 'strap', 'blue', 'star', 'blue', 0.6, 1],
  'dianella-tasmanica': ['strap', 'strap', 'dark', 'star', 'blue', 1, 1.2],
  'dichanthium-sericeum': ['tussock', 'grass', 'blue', 'plume', 'cream', 0.6, 0.2],
  'dichondra-repens': ['mat', 'round', 'green', null, null, 0.1, 1.5],
  'dillwynia-cinerascens': ['shrub', 'needle', 'grey', 'pea', 'yellow', 1, 1],
  'diplarrena-moraea': ['strap', 'strap', 'green', 'star', 'white', 0.6, 0.7],
  'disphyma-crassifolium': ['mat', 'succulent', 'green', 'daisy', 'purple', 0.1, 1.5],
  'duma-florulenta': ['shrub', 'needle', 'grey', 'star', 'white', 1.5, 2],
  'einadia-nutans': ['mat', 'lance', 'grey', 'ball', 'red', 0.6, 1.5],
  'enchylaena-tomentosa': ['mat', 'needle', 'grey', 'ball', 'red', 0.6, 1],
  'epacris-impressa': ['shrub', 'needle', 'dark', 'bell', 'pink', 1, 0.5],
  'eutaxia-microphylla': ['shrub', 'needle', 'green', 'pea', 'yellow', 1, 0.8],
  'geranium-retrorsum': ['clump', 'cut', 'green', 'star', 'pink', 0.3, 0.8],
  'glycine-tabacina': ['climber', 'round', 'green', 'pea', 'purple', 1, 0.5],
  'goodenia-ovata': ['shrub', 'round', 'green', 'star', 'yellow', 2, 2],
  'hakea-nodosa': ['shrub', 'needle', 'green', 'spike', 'yellow', 2.5, 1.5],
  'hardenbergia-violacea': ['climber', 'lance', 'dark', 'pea', 'purple', 1.5, 2],
  'indigofera-australis': ['shrub', 'round', 'blue', 'spike', 'purple', 2, 1.5],
  'kennedia-prostrata': ['mat', 'round', 'green', 'pea', 'red', 0.1, 2],
  'leptorhynchos-squamatus': ['clump', 'lance', 'green', 'ball', 'yellow', 0.25, 0.4],
  'leptorhynchos-tenuifolius': ['clump', 'needle', 'green', 'ball', 'yellow', 0.3, 0.3],
  'leptospermum-continentale': ['tall', 'needle', 'dark', 'daisy', 'white', 3, 1.5],
  'leucophyta-brownii': ['clump', 'needle', 'silver', 'ball', 'cream', 0.6, 1.2],
  'linum-marginale': ['clump', 'needle', 'blue', 'star', 'blue', 0.5, 0.3],
  'lomandra-filiformis': ['tussock', 'grass', 'green', 'spike', 'yellow', 0.25, 0.2],
  'lomandra-longifolia': ['strap', 'strap', 'green', 'spike', 'cream', 0.8, 1],
  'lomandra-multiflora': ['strap', 'strap', 'blue', 'spike', 'yellow', 0.6, 0.4],
  'melicytus-dentatus': ['tall', 'lance', 'dark', 'star', 'cream', 3, 2],
  'microlaena-stipoides': ['tussock', 'grass', 'green', 'plume', 'cream', 0.2, 0.5],
  'microseris-walteri': ['clump', 'lance', 'green', 'daisy', 'yellow', 0.3, 0.2],
  'patersonia-fragilis': ['strap', 'strap', 'blue', 'star', 'purple', 0.5, 0.4],
  'patersonia-occidentalis': ['strap', 'strap', 'green', 'star', 'purple', 0.6, 0.5],
  'pelargonium-australe': ['clump', 'round', 'green', 'star', 'pink', 0.5, 0.7],
  'pelargonium-rodneyanum': ['clump', 'round', 'green', 'star', 'pink', 0.25, 0.4],
  'pimelea-glauca': ['shrub', 'lance', 'blue', 'ball', 'white', 0.8, 0.8],
  'poa-labillardierei': ['tussock', 'grass', 'blue', 'plume', 'cream', 0.9, 1],
  'poa-morrisii': ['tussock', 'grass', 'green', 'plume', 'cream', 0.4, 0.5],
  'pomaderris-racemosa': ['tall', 'round', 'green', 'ball', 'cream', 4, 2],
  'pycnosorus-globosus': ['clump', 'lance', 'grey', 'ball', 'yellow', 0.6, 0.6],
  'ricinocarpos-pinifolius': ['shrub', 'needle', 'green', 'star', 'white', 2, 2],
  'rubus-parvifolius': ['mat', 'cut', 'green', 'star', 'pink', 0.6, 1.5],
  'scaevola-aemula': ['clump', 'round', 'green', 'star', 'purple', 0.4, 1],
  'solanum-aviculare': ['tall', 'lance', 'dark', 'star', 'purple', 2.5, 2.5],
  'spyridium-parvifolium': ['shrub', 'round', 'grey', 'ball', 'white', 1.5, 1.5],
  'stylidium-armeria': ['strap', 'grass', 'green', 'spike', 'pink', 0.4, 0.4],
  'swainsona-lessertifolia': ['clump', 'cut', 'grey', 'pea', 'purple', 0.3, 0.6],
  'themeda-triandra': ['tussock', 'grass', 'blue', 'plume', 'red', 0.7, 0.7],
  'veronica-gracilis': ['mat', 'round', 'green', 'star', 'blue', 0.2, 0.8],
  'viola-hederacea': ['mat', 'round', 'green', 'star', 'purple', 0.15, 1.5],
  'wahlenbergia-capillaris': ['clump', 'needle', 'green', 'bell', 'blue', 0.4, 0.2],
  'wahlenbergia-gracilis': ['clump', 'needle', 'green', 'bell', 'blue', 0.3, 0.3],
  'wahlenbergia-stricta': ['clump', 'needle', 'green', 'bell', 'blue', 0.7, 0.4],
  'xerochrysum-palustre': ['clump', 'lance', 'green', 'daisy', 'yellow', 0.8, 0.6],
  'xerochrysum-viscosum': ['clump', 'lance', 'green', 'daisy', 'yellow', 0.7, 0.6],
}

// a plant that is not in the table (an older link, say) is drawn as a plain green shrub
const PLAIN: Row = ['shrub', 'lance', 'green', null, null, 1.2, 1]

export function lookOf(id: string): Look {
  const [shape, leaf, colour, flowerShape, flowerColour, height, spread] = ROWS[id] ?? PLAIN
  return { shape, leaf, colour, flower: flowerShape && flowerColour ? [flowerShape, flowerColour] : null, height, spread }
}
