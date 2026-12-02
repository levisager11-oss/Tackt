// The source for the maps: which countries, which real places, which ranges.
// `node scripts/build-maps.mjs` turns this into src/data/maps/<id>.json.
//
// A place is [name, kind, flags?, lon?, lat?, lookup?]
//   kind: C capital · Y city · T town · V village · R resort · P peak · G cargo
//   flags: "*" = a hub from the start (fast trains stop here)
//   lon/lat: only where the place is not in the city list (or to pin it)
//   lookup: the name in the city list, when it differs from the name shown

export const COUNTRIES = [
  {
    id: "ch", iso: "756", cc: "CH", bbox: [5.8, 45.75, 10.6, 47.9], detail: "10m",
    ranges: [],
    mountains: [
      // Bernese Alps
      [[6.95, 46.42], [7.4, 46.56], [7.75, 46.6], [8.05, 46.62], [8.33, 46.66], [8.42, 46.52], [8.1, 46.42], [7.7, 46.37], [7.3, 46.3], [7.02, 46.32]],
      // Valais Alps
      [[7.0, 45.9], [7.08, 46.14], [7.5, 46.21], [7.9, 46.25], [8.15, 46.3], [8.42, 46.42], [8.5, 46.22], [8.15, 46.02], [7.9, 45.88], [7.45, 45.85]],
      // Gotthard and Glarus Alps
      [[8.42, 46.46], [8.4, 46.82], [8.75, 46.93], [9.12, 46.97], [9.36, 46.8], [9.22, 46.6], [9.12, 46.4], [8.95, 46.3], [8.68, 46.33]],
      // Graubünden
      [[9.66, 46.97], [10.1, 46.98], [10.47, 46.75], [10.3, 46.42], [10.0, 46.28], [9.6, 46.33], [9.45, 46.52], [9.6, 46.75]],
      // Jura
      [[5.95, 46.5], [6.3, 46.9], [6.68, 47.18], [7.0, 47.36], [7.16, 47.3], [6.86, 47.06], [6.5, 46.8], [6.2, 46.46]],
    ],
    lakes: [
      [[6.66, 46.8], [6.78, 46.87], [6.92, 46.96], [7.04, 47.01], [7.07, 46.98], [6.97, 46.9], [6.85, 46.83], [6.7, 46.78]], // Neuchâtel
      [[8.545, 47.355], [8.6, 47.32], [8.7, 47.25], [8.82, 47.215], [8.95, 47.22], [8.95, 47.2], [8.8, 47.19], [8.68, 47.22], [8.58, 47.29], [8.53, 47.34]], // Zurich
      [[8.33, 47.04], [8.4, 47.06], [8.47, 47.0], [8.6, 46.99], [8.62, 46.9], [8.58, 46.9], [8.56, 46.97], [8.45, 46.97], [8.38, 47.0], [8.33, 47.02]], // Lucerne
      [[7.64, 46.745], [7.72, 46.7], [7.84, 46.68], [7.83, 46.66], [7.7, 46.67], [7.63, 46.73]], // Thun
      [[7.89, 46.69], [8.03, 46.75], [8.04, 46.73], [7.9, 46.67]], // Brienz
      [[7.08, 47.04], [7.22, 47.12], [7.24, 47.1], [7.1, 47.02]], // Biel
      [[9.08, 47.13], [9.3, 47.13], [9.3, 47.11], [9.08, 47.11]], // Walen
    ],
    start: ["Zurich", "Lucerne", "Olten"],
    places: [
      ["Zurich", "Y", "*", 8.54, 47.378], ["Bern", "C", "*", 7.447, 46.948], ["Basel", "Y", "*", 7.589, 47.548],
      ["Geneva", "Y", "*", 6.143, 46.21], ["Lausanne", "T", "*", 6.633, 46.52], ["Lucerne", "T", "", 8.31, 47.05],
      ["Winterthur", "T", "", 8.724, 47.5], ["St. Gallen", "T", "", 9.37, 47.424], ["Lugano", "R", "", 8.952, 46.005],
      ["Biel", "T", "", 7.247, 47.137], ["Thun", "V", "", 7.628, 46.758], ["Chur", "T", "", 9.53, 46.85],
      ["Fribourg", "V", "", 7.16, 46.803], ["Neuchâtel", "V", "", 6.93, 46.992], ["Schaffhausen", "V", "", 8.634, 47.697],
      ["Sion", "T", "", 7.36, 46.23], ["Interlaken", "R", "", 7.863, 46.686], ["Montreux", "R", "", 6.911, 46.433],
      ["Zermatt", "P", "", 7.749, 46.02], ["St. Moritz", "P", "", 9.838, 46.497], ["Davos", "P", "", 9.836, 46.802],
      ["Andermatt", "P", "", 8.594, 46.635], ["Bellinzona", "T", "", 9.022, 46.193], ["Olten", "V", "", 7.904, 47.35],
      ["Zug", "V", "", 8.515, 47.172], ["Yverdon", "V", "", 6.641, 46.778], ["Delémont", "V", "", 7.344, 47.365],
      ["Glarus", "V", "", 9.066, 47.04], ["Chiasso Yard", "G", "", 9.03, 45.835], ["Visp Works", "G", "", 7.882, 46.293],
      ["Buchs Yard", "G", "", 9.475, 47.167],
    ],
  },
  {
    id: "nl", iso: "528", cc: "NL", bbox: [3.25, 50.7, 7.3, 53.6], detail: "10m",
    ranges: [], mountains: [],
    start: ["Utrecht", "Amsterdam", "Amersfoort"],
    places: [
      ["Amsterdam", "C", "*"], ["Rotterdam", "Y", "*"], ["The Hague", "Y", "*", 4.31, 52.08], ["Utrecht", "Y", "*"],
      ["Eindhoven", "Y", "*"], ["Groningen", "T", "*"], ["Tilburg", "T"], ["Almere", "T", "", 5.22, 52.37],
      ["Breda", "T"], ["Nijmegen", "T"], ["Enschede", "T"], ["Arnhem", "T", "", 5.9, 52.0], ["Zwolle", "T"],
      ["Maastricht", "T"], ["Leeuwarden", "T"], ["Apeldoorn", "V"], ["Den Bosch", "V", "", 5.3, 51.69],
      ["Amersfoort", "V"], ["Alkmaar", "V"], ["Emmen", "V"], ["Venlo", "V"], ["Lelystad", "V"],
      ["Zandvoort", "R", "", 4.53, 52.375], ["Texel", "R", "", 4.8, 53.055], ["Vlissingen", "R", "", 3.575, 51.445],
      ["Giethoorn", "R", "", 6.08, 52.74], ["Dordrecht", "V"], ["Heerenveen", "V"], ["Roermond", "V"],
      ["Maasvlakte Port", "G", "", 4.03, 51.955], ["Delfzijl Port", "G", "", 6.93, 53.33], ["Terneuzen Port", "G", "", 3.83, 51.33],
    ],
  },
  {
    id: "it", iso: "380", cc: "IT", bbox: [6.5, 36.5, 18.7, 47.2],
    ranges: ["ALPS", "APPENNINI", "Calabria"], mountains: [],
    carve: ["Turin", "Bolzano", "Genoa"],
    start: ["Bologna", "Parma", "Verona"],
    places: [
      ["Rome", "C", "*", 12.5, 41.9], ["Milan", "Y", "*", 9.19, 45.465], ["Naples", "Y", "*", 14.25, 40.85],
      ["Turin", "Y", "*", 7.68, 45.07], ["Bologna", "Y", "*", 11.34, 44.495], ["Florence", "Y", "*", 11.25, 43.77],
      ["Venice", "R", "*", 12.33, 45.44], ["Genoa", "T", "", 8.93, 44.41], ["Verona", "T", "", 10.99, 45.44],
      ["Bari", "T", "", 16.87, 41.12], ["Palermo", "Y", "", 13.36, 38.12], ["Catania", "T", "", 15.09, 37.5],
      ["Reggio Calabria", "V", "", 15.65, 38.11], ["Trieste", "T", "", 13.77, 45.65], ["Pisa", "V", "", 10.4, 43.72],
      ["Perugia", "V", "", 12.39, 43.11], ["Ancona", "T", "", 13.51, 43.6], ["Pescara", "V", "", 14.21, 42.46],
      ["Rimini", "R", "", 12.57, 44.06], ["Cagliari", "T", "", 9.11, 39.22], ["Olbia", "V", "", 9.5, 40.92],
      ["Lecce", "V", "", 18.17, 40.35], ["Sanremo", "R", "", 7.78, 43.82], ["Cefalù", "R", "", 14.02, 38.04],
      ["Riva del Garda", "R", "", 10.84, 45.89], ["Cortina", "P", "", 12.14, 46.54], ["Aosta", "P", "", 7.32, 45.74],
      ["Bormio", "P", "", 10.37, 46.47], ["L'Aquila", "P", "", 13.4, 42.35], ["Bolzano", "T", "", 11.35, 46.5],
      ["Parma", "V", "", 10.33, 44.8], ["Foggia", "V", "", 15.55, 41.46], ["Cosenza", "V", "", 16.25, 39.3],
      ["Potenza", "V", "", 15.8, 40.64], ["Grosseto", "V", "", 11.11, 42.76],
      ["Taranto Works", "G", "", 17.23, 40.47], ["La Spezia Port", "G", "", 9.82, 44.1], ["Civitavecchia Port", "G", "", 11.8, 42.09],
    ],
  },
  {
    id: "gb", iso: "826", cc: "GB", bbox: [-8.2, 49.85, 1.95, 58.75],
    ranges: ["Grampian Mts.", "Cambrian Mts."],
    mountains: [
      // Pennines
      [[-2.45, 54.9], [-1.95, 54.85], [-1.75, 54.2], [-1.7, 53.6], [-1.75, 53.2], [-2.05, 53.15], [-2.2, 53.7], [-2.3, 54.3]],
      // Lake District
      [[-3.4, 54.7], [-2.75, 54.7], [-2.7, 54.3], [-3.3, 54.25]],
      // Northwest Highlands
      [[-5.6, 57.1], [-4.7, 57.3], [-4.4, 58.0], [-4.9, 58.5], [-5.4, 58.2], [-5.8, 57.6]],
    ],
    start: ["Birmingham", "Oxford", "Nottingham"],
    places: [
      ["London", "C", "*", -0.126, 51.508], ["Birmingham", "Y", "*", -1.9, 52.48], ["Manchester", "Y", "*", -2.24, 53.48],
      ["Glasgow", "Y", "*", -4.25, 55.86], ["Edinburgh", "Y", "*", -3.19, 55.95], ["Leeds", "Y", "*", -1.55, 53.8],
      ["Liverpool", "T", "", -2.98, 53.41], ["Newcastle", "T", "*", -1.61, 54.98], ["Bristol", "T", "*", -2.59, 51.455],
      ["Swansea", "T", "", -3.94, 51.62], ["Nottingham", "T", "", -1.15, 52.95], ["Southampton", "T", "", -1.4, 50.9],
      ["Plymouth", "T", "", -4.14, 50.37], ["Norwich", "T", "", 1.3, 52.63], ["Cambridge", "V", "", 0.12, 52.2],
      ["Oxford", "V", "", -1.26, 51.75], ["Brighton", "R", "", -0.14, 50.83], ["Hull", "V", "", -0.34, 53.745],
      ["Aberdeen", "T", "", -2.1, 57.15], ["Inverness", "V", "", -4.22, 57.48], ["Dundee", "V", "", -2.97, 56.46],
      ["Carlisle", "V", "", -2.94, 54.89], ["Exeter", "V", "", -3.53, 50.72], ["Penzance", "R", "", -5.54, 50.12],
      ["Scarborough", "R", "", -0.4, 54.28], ["Aberystwyth", "V", "", -4.08, 52.415], ["Belfast", "T", "", -5.93, 54.6],
      ["Fort William", "P", "", -5.11, 56.82], ["Windermere", "P", "", -2.91, 54.38], ["Snowdon", "P", "", -4.08, 53.07],
      ["Dover", "V", "", 1.31, 51.13], ["Lincoln", "V", "", -0.54, 53.23], ["Cardiff", "T", "", -3.18, 51.48],
      ["Felixstowe Port", "G", "", 1.33, 51.96], ["Teesport", "G", "", -1.15, 54.6], ["Milford Haven Port", "G", "", -5.04, 51.71],
    ],
  },
  {
    id: "fr", iso: "250", cc: "FR", bbox: [-5.2, 42.25, 8.35, 51.15],
    ranges: ["ALPS", "PYRENEES", "Jura", "Vosges"],
    mountains: [
      // Massif Central
      [[2.3, 45.9], [3.3, 45.95], [4.2, 45.4], [4.3, 44.6], [3.7, 44.0], [2.9, 43.9], [2.2, 44.5], [2.0, 45.3]],
    ],
    carve: ["Grenoble", "Nice"],
    start: ["Paris", "Reims", "Lille"],
    places: [
      ["Paris", "C", "*", 2.35, 48.857], ["Lyon", "Y", "*", 4.835, 45.76], ["Marseille", "Y", "*", 5.37, 43.3],
      ["Toulouse", "Y", "*", 1.44, 43.6], ["Bordeaux", "Y", "*", -0.58, 44.84], ["Lille", "Y", "*", 3.06, 50.63],
      ["Nantes", "T", "*", -1.55, 47.22], ["Strasbourg", "T", "*", 7.75, 48.58], ["Nice", "R", "*", 7.26, 43.7],
      ["Rennes", "T", "", -1.68, 48.11], ["Montpellier", "T", "", 3.88, 43.61], ["Dijon", "T", "", 5.04, 47.32],
      ["Reims", "V", "", 4.03, 49.26], ["Rouen", "V", "", 1.1, 49.44], ["Tours", "V", "", 0.69, 47.39],
      ["Orléans", "V", "", 1.9, 47.9], ["Clermont-Ferrand", "T", "", 3.08, 45.78], ["Limoges", "V", "", 1.26, 45.83],
      ["Grenoble", "T", "", 5.72, 45.19], ["Brest", "T", "", -4.49, 48.39], ["Caen", "V", "", -0.37, 49.18],
      ["Metz", "V", "", 6.18, 49.12], ["Mulhouse", "V", "", 7.34, 47.75], ["Perpignan", "V", "", 2.9, 42.7],
      ["Biarritz", "R", "", -1.56, 43.48], ["La Rochelle", "R", "", -1.15, 46.16], ["Saint-Malo", "R", "", -2.01, 48.65],
      ["Chamonix", "P", "", 6.87, 45.92], ["Luchon", "P", "", 0.59, 42.79], ["Briançon", "P", "", 6.64, 44.9],
      ["Avignon", "V", "", 4.81, 43.95], ["Amiens", "V", "", 2.3, 49.89], ["Poitiers", "V", "", 0.34, 46.58],
      ["Besançon", "V", "", 6.02, 47.24], ["Le Mans", "V", "", 0.2, 48.0], ["Pau", "V", "", -0.37, 43.3],
      ["Annecy", "R", "", 6.13, 45.9], ["Bourges", "V", "", 2.4, 47.08],
      ["Le Havre Port", "G", "", 0.11, 49.49], ["Dunkirk Port", "G", "", 2.38, 51.03], ["Saint-Nazaire Yard", "G", "", -2.2, 47.28],
    ],
  },
  {
    id: "de", iso: "276", cc: "DE", bbox: [5.75, 47.2, 15.15, 55.1],
    ranges: ["ALPS", "Harz", "Böhmerwald", "Erzgebirge"],
    mountains: [
      // Black Forest
      [[7.85, 48.8], [8.5, 48.75], [8.45, 47.85], [7.95, 47.75], [7.8, 48.2]],
      // Thuringian Forest
      [[10.2, 50.9], [10.6, 50.85], [11.3, 50.5], [11.2, 50.35], [10.5, 50.55]],
    ],
    carve: ["Freiburg"],
    start: ["Frankfurt", "Kassel", "Würzburg"],
    places: [
      ["Berlin", "C", "*", 13.405, 52.52], ["Hamburg", "Y", "*", 9.99, 53.55], ["Munich", "Y", "*", 11.575, 48.137],
      ["Cologne", "Y", "*", 6.96, 50.94], ["Frankfurt", "Y", "*", 8.68, 50.11], ["Stuttgart", "Y", "*", 9.18, 48.78],
      ["Dortmund", "T", "*", 7.47, 51.51], ["Leipzig", "T", "*", 12.37, 51.34], ["Dresden", "T", "", 13.74, 51.05],
      ["Hanover", "T", "*", 9.73, 52.37], ["Nuremberg", "T", "*", 11.08, 49.45], ["Bremen", "T", "", 8.81, 53.08],
      ["Mannheim", "T", "", 8.47, 49.49], ["Karlsruhe", "V", "", 8.4, 49.01], ["Freiburg", "T", "", 7.85, 47.995],
      ["Kassel", "V", "", 9.48, 51.31], ["Erfurt", "V", "", 11.03, 50.98], ["Magdeburg", "V", "", 11.63, 52.13],
      ["Rostock", "T", "", 12.13, 54.09], ["Kiel", "V", "", 10.13, 54.32], ["Lübeck", "V", "", 10.69, 53.87],
      ["Münster", "V", "", 7.63, 51.96], ["Bielefeld", "V", "", 8.53, 52.02], ["Würzburg", "V", "", 9.93, 49.79],
      ["Regensburg", "V", "", 12.1, 49.02], ["Augsburg", "V", "", 10.9, 48.37], ["Ulm", "V", "", 9.99, 48.4],
      ["Saarbrücken", "V", "", 7.0, 49.23], ["Aachen", "V", "", 6.08, 50.78], ["Koblenz", "V", "", 7.6, 50.36],
      ["Garmisch", "P", "", 11.1, 47.49], ["Berchtesgaden", "P", "", 13.0, 47.63], ["Oberstdorf", "P", "", 10.28, 47.41],
      ["Brocken", "P", "", 10.62, 51.8], ["Sylt", "R", "", 8.31, 54.91], ["Rügen", "R", "", 13.62, 54.4],
      ["Konstanz", "R", "", 9.17, 47.66], ["Cuxhaven", "R", "", 8.69, 53.87], ["Cottbus", "V", "", 14.33, 51.76],
      ["Chemnitz", "V", "", 12.92, 50.83], ["Passau", "V", "", 13.46, 48.57],
      ["Duisburg Port", "G", "", 6.74, 51.44], ["Bremerhaven Port", "G", "", 8.58, 53.55], ["Wolfsburg Works", "G", "", 10.79, 52.42],
      ["Ingolstadt Works", "G", "", 11.42, 48.77],
    ],
  },
  {
    id: "jp", iso: "392", cc: "JP", bbox: [129.3, 30.9, 145.9, 45.6],
    ranges: [],
    mountains: [
      // Japanese Alps
      [[137.2, 36.9], [138.0, 36.95], [138.6, 36.3], [138.5, 35.5], [138.0, 35.2], [137.5, 35.5], [137.0, 36.1]],
      // Ou Mountains (Tohoku)
      [[140.5, 40.9], [141.0, 40.8], [141.0, 39.5], [140.6, 38.2], [140.2, 37.4], [139.8, 37.5], [140.2, 38.6], [140.5, 39.8]],
      // Central Hokkaido
      [[142.4, 44.0], [143.3, 43.9], [143.4, 43.0], [142.9, 42.4], [142.4, 42.8], [142.3, 43.5]],
      // Chugoku Mountains
      [[131.8, 34.6], [133.0, 35.15], [134.4, 35.3], [134.5, 35.05], [133.2, 34.8], [132.0, 34.35]],
      // Shikoku Mountains
      [[132.8, 33.75], [133.6, 33.95], [134.3, 33.95], [134.2, 33.7], [133.3, 33.55]],
      // Kyushu Mountains
      [[130.9, 33.0], [131.4, 32.9], [131.3, 32.2], [130.9, 32.0], [130.8, 32.5]],
      // Kii Mountains
      [[135.5, 34.3], [136.2, 34.4], [136.1, 33.8], [135.6, 33.8]],
    ],
    start: ["Tokyo", "Shizuoka", "Nagoya"],
    places: [
      ["Tokyo", "C", "*", 139.76, 35.68], ["Osaka", "Y", "*", 135.5, 34.69], ["Nagoya", "Y", "*", 136.9, 35.18],
      ["Sapporo", "Y", "*", 141.35, 43.06], ["Fukuoka", "Y", "*", 130.4, 33.59], ["Hiroshima", "T", "*", 132.46, 34.39],
      ["Sendai", "T", "*", 140.87, 38.27], ["Niigata", "T", "", 139.04, 37.92], ["Kanazawa", "T", "", 136.65, 36.56],
      ["Nagano", "P", "", 138.19, 36.65], ["Shizuoka", "T", "", 138.38, 34.98], ["Okayama", "T", "", 133.92, 34.66],
      ["Matsuyama", "V", "", 132.77, 33.84], ["Kochi", "V", "", 133.53, 33.56], ["Kagoshima", "T", "", 130.56, 31.6],
      ["Kumamoto", "T", "", 130.71, 32.8], ["Nagasaki", "V", "", 129.87, 32.75], ["Beppu", "R", "", 131.5, 33.28],
      ["Hakodate", "T", "", 140.73, 41.77], ["Asahikawa", "V", "", 142.37, 43.77], ["Kushiro", "V", "", 144.38, 42.98],
      ["Aomori", "V", "", 140.74, 40.82], ["Morioka", "V", "", 141.15, 39.7], ["Akita", "V", "", 140.1, 39.72],
      ["Fukushima", "V", "", 140.47, 37.75], ["Hakone", "R", "", 139.02, 35.23], ["Nikko", "P", "", 139.62, 36.75],
      ["Takayama", "P", "", 137.25, 36.14], ["Matsue", "V", "", 133.05, 35.47], ["Tottori", "V", "", 134.24, 35.5],
      ["Ise", "R", "", 136.71, 34.49], ["Miyazaki", "R", "", 131.42, 31.91], ["Kyoto", "R", "", 135.77, 35.01],
      ["Muroran Port", "G", "", 140.97, 42.32], ["Kashima Port", "G", "", 140.62, 35.97], ["Tokuyama Works", "G", "", 131.81, 34.05],
    ],
  },
  {
    id: "za", iso: "710", cc: "ZA", bbox: [16.3, -35.0, 33.0, -22.0],
    ranges: ["DRAKENSBERG"],
    mountains: [
      // Cape Fold Mountains
      [[19.0, -33.2], [20.5, -33.4], [22.5, -33.45], [24.0, -33.5], [24.0, -33.75], [22.3, -33.75], [20.3, -33.8], [19.2, -33.7]],
    ],
    start: ["Johannesburg", "Pretoria", "Welkom"],
    places: [
      ["Pretoria", "C", "*", 28.19, -25.75], ["Johannesburg", "Y", "*", 28.04, -26.2], ["Cape Town", "Y", "*", 18.42, -33.92],
      ["Durban", "Y", "*", 31.03, -29.86], ["Gqeberha", "T", "*", 25.6, -33.96], ["Bloemfontein", "T", "*", 26.21, -29.12],
      ["East London", "T", "", 27.91, -33.01], ["Kimberley", "T", "", 24.76, -28.74], ["Polokwane", "V", "", 29.45, -23.9],
      ["Mbombela", "V", "", 30.97, -25.47], ["Pietermaritzburg", "V", "", 30.38, -29.6], ["Upington", "V", "", 21.26, -28.45],
      ["George", "R", "", 22.46, -33.96], ["Hermanus", "R", "", 19.24, -34.42], ["Beaufort West", "V", "", 22.58, -32.35],
      ["De Aar", "V", "", 24.01, -30.65], ["Springbok", "V", "", 17.89, -29.66], ["Mahikeng", "V", "", 25.64, -25.86],
      ["Welkom", "V", "", 26.73, -27.98], ["Newcastle", "V", "", 29.93, -27.76], ["Ladysmith", "V", "", 29.78, -28.56],
      ["Mthatha", "V", "", 28.78, -31.59], ["Komani", "V", "", 26.88, -31.9], ["Graaff-Reinet", "V", "", 24.54, -32.25],
      ["Worcester", "V", "", 19.44, -33.65], ["Musina", "V", "", 30.04, -22.35], ["Skukuza", "R", "", 31.59, -24.99],
      ["Underberg", "P", "", 29.49, -29.79], ["Clarens", "P", "", 28.42, -28.52], ["Margate", "R", "", 30.37, -30.86],
      ["Jeffreys Bay", "R", "", 24.91, -34.05], ["Calvinia", "V", "", 19.78, -31.47],
      ["Rustenburg Works", "G", "", 27.24, -25.67], ["Richards Bay Port", "G", "", 32.04, -28.78],
      ["Saldanha Port", "G", "", 17.95, -33.01], ["Sishen Mine", "G", "", 23.0, -27.75],
    ],
  },
  {
    id: "au", iso: "036", cc: "AU", bbox: [112.5, -44.0, 154.3, -10.2],
    ranges: ["Australian Alps", "Flinders Ranges", "MacDonnell Ranges", "Hamersley Ra.", "Blue Mts."],
    mountains: [],
    start: ["Sydney", "Canberra", "Dubbo"],
    places: [
      ["Canberra", "C", "*", 149.13, -35.28], ["Sydney", "Y", "*", 151.21, -33.87], ["Melbourne", "Y", "*", 144.96, -37.81],
      ["Brisbane", "Y", "*", 153.03, -27.47], ["Perth", "Y", "*", 115.86, -31.95], ["Adelaide", "Y", "*", 138.6, -34.93],
      ["Darwin", "T", "*", 130.84, -12.46], ["Hobart", "T", "", 147.33, -42.88], ["Cairns", "R", "", 145.77, -16.92],
      ["Townsville", "T", "", 146.82, -19.26], ["Alice Springs", "V", "", 133.88, -23.7], ["Kalgoorlie", "V", "", 121.47, -30.75],
      ["Broome", "R", "", 122.24, -17.96], ["Geraldton", "V", "", 114.61, -28.77], ["Albany", "V", "", 117.88, -35.02],
      ["Esperance", "V", "", 121.89, -33.86], ["Rockhampton", "V", "", 150.51, -23.38], ["Mackay", "V", "", 149.19, -21.14],
      ["Coffs Harbour", "R", "", 153.11, -30.3], ["Dubbo", "V", "", 148.6, -32.25], ["Broken Hill", "V", "", 141.47, -31.95],
      ["Mildura", "V", "", 142.16, -34.19], ["Albury", "V", "", 146.92, -36.08], ["Launceston", "V", "", 147.14, -41.44],
      ["Ceduna", "V", "", 133.68, -32.13], ["Coober Pedy", "V", "", 134.72, -29.01],
      ["Katherine", "V", "", 132.27, -14.47], ["Tennant Creek", "V", "", 134.19, -19.65], ["Uluru", "R", "", 130.99, -25.24],
      ["Thredbo", "P", "", 148.3, -36.5], ["Longreach", "V", "", 144.25, -23.44], ["Charleville", "V", "", 146.24, -26.4],
      ["Carnarvon", "V", "", 113.66, -24.88], ["Kununurra", "V", "", 128.74, -15.77], ["Mount Gambier", "V", "", 140.78, -37.83],
      ["Port Hedland", "G", "", 118.6, -20.31], ["Mount Isa Mine", "G", "", 139.49, -20.73], ["Whyalla Works", "G", "", 137.52, -33.03],
      ["Newman Mine", "G", "", 119.73, -23.36],
    ],
  },
  {
    id: "in", iso: "356", cc: "IN", bbox: [68.0, 7.5, 97.5, 36.0],
    ranges: ["HIMALAYAS", "KARAKORAM RA.", "WESTERN GHATS", "EASTERN GHATS", "Satpura Range", "Southern Ghats"],
    mountains: [],
    carve: ["Pune", "Coimbatore", "Guwahati"],
    start: ["New Delhi", "Agra", "Jaipur"],
    places: [
      ["New Delhi", "C", "*", 77.21, 28.61], ["Mumbai", "Y", "*", 72.88, 19.08], ["Kolkata", "Y", "*", 88.36, 22.57],
      ["Chennai", "Y", "*", 80.27, 13.08], ["Bengaluru", "Y", "*", 77.59, 12.97], ["Hyderabad", "Y", "*", 78.49, 17.39],
      ["Ahmedabad", "T", "*", 72.57, 23.02], ["Pune", "T", "", 73.86, 18.52], ["Jaipur", "T", "*", 75.79, 26.91],
      ["Lucknow", "T", "*", 80.95, 26.85], ["Nagpur", "T", "*", 79.09, 21.15], ["Bhopal", "T", "", 77.41, 23.26],
      ["Indore", "V", "", 75.86, 22.72], ["Patna", "T", "", 85.14, 25.6], ["Varanasi", "R", "", 82.99, 25.32],
      ["Agra", "R", "", 78.01, 27.18], ["Goa", "R", "", 73.83, 15.49], ["Kochi", "T", "", 76.27, 9.93],
      ["Thiruvananthapuram", "V", "", 76.94, 8.52], ["Madurai", "V", "", 78.12, 9.93], ["Coimbatore", "V", "", 76.96, 11.0],
      ["Visakhapatnam", "T", "", 83.22, 17.69], ["Bhubaneswar", "V", "", 85.82, 20.3], ["Guwahati", "T", "", 91.74, 26.14],
      ["Darjeeling", "P", "", 88.26, 27.04], ["Shimla", "P", "", 77.17, 31.1], ["Srinagar", "P", "", 74.8, 34.08],
      ["Leh", "P", "", 77.58, 34.15], ["Amritsar", "V", "", 74.87, 31.63], ["Jodhpur", "V", "", 73.02, 26.24],
      ["Udaipur", "R", "", 73.71, 24.59], ["Surat", "V", "", 72.83, 21.17], ["Rajkot", "V", "", 70.8, 22.3],
      ["Raipur", "V", "", 81.63, 21.25], ["Mangaluru", "V", "", 74.86, 12.91], ["Vijayawada", "V", "", 80.65, 16.51],
      ["Prayagraj", "V", "", 81.85, 25.44], ["Imphal", "V", "", 93.94, 24.82], ["Aurangabad", "V", "", 75.34, 19.88],
      ["Hubballi", "V", "", 75.12, 15.36], ["Puducherry", "R", "", 79.81, 11.94],
      ["Jamshedpur Works", "G", "", 86.2, 22.8], ["Kandla Port", "G", "", 70.22, 23.03], ["Tuticorin Port", "G", "", 78.13, 8.76],
    ],
  },
  {
    id: "br", iso: "076", cc: "BR", bbox: [-74.2, -33.9, -34.6, 5.4],
    ranges: ["Serra do Mar", "Serra da Mantiqueira", "Serra do Espinhaço", "Serra Geral"],
    mountains: [],
    carve: ["Belo Horizonte", "Curitiba", "São Paulo"],
    start: ["São Paulo", "Rio de Janeiro", "Ribeirão Preto"],
    places: [
      ["Brasília", "C", "*", -47.88, -15.79], ["São Paulo", "Y", "*", -46.63, -23.55], ["Rio de Janeiro", "Y", "*", -43.2, -22.91],
      ["Belo Horizonte", "Y", "*", -43.94, -19.92], ["Salvador", "Y", "*", -38.5, -12.97], ["Recife", "T", "*", -34.9, -8.05],
      ["Fortaleza", "T", "*", -38.53, -3.73], ["Manaus", "T", "*", -60.02, -3.12], ["Belém", "T", "*", -48.5, -1.46],
      ["Curitiba", "T", "*", -49.27, -25.43], ["Porto Alegre", "T", "*", -51.23, -30.03], ["Goiânia", "T", "", -49.25, -16.68],
      ["Campo Grande", "V", "", -54.62, -20.45], ["Cuiabá", "V", "", -56.1, -15.6], ["Porto Velho", "V", "", -63.9, -8.76],
      ["Rio Branco", "V", "", -67.81, -9.97], ["Boa Vista", "V", "", -60.67, 2.82], ["Macapá", "V", "", -51.07, 0.03],
      ["São Luís", "T", "", -44.3, -2.53], ["Teresina", "V", "", -42.8, -5.09], ["Natal", "R", "", -35.21, -5.79],
      ["Maceió", "R", "", -35.74, -9.67], ["Aracaju", "V", "", -37.07, -10.91], ["Vitória", "T", "", -40.31, -20.32],
      ["Florianópolis", "R", "", -48.55, -27.6], ["Foz do Iguaçu", "R", "", -54.59, -25.55], ["Uberlândia", "V", "", -48.28, -18.92],
      ["Ribeirão Preto", "V", "", -47.81, -21.18], ["Londrina", "V", "", -51.16, -23.31], ["Palmas", "V", "", -48.33, -10.18],
      ["Imperatriz", "V", "", -47.49, -5.53], ["Petrolina", "V", "", -40.5, -9.4], ["Vitória da Conquista", "V", "", -40.84, -14.86],
      ["Montes Claros", "V", "", -43.86, -16.73], ["Bonito", "R", "", -56.48, -21.13], ["Porto Seguro", "R", "", -39.06, -16.45],
      ["Campos do Jordão", "P", "", -45.59, -22.74], ["São Joaquim", "P", "", -49.93, -28.29], ["Santarém", "V", "", -54.71, -2.44],
      ["Tefé", "V", "", -64.71, -3.37], ["Tabatinga", "V", "", -69.94, -4.25],
      ["Carajás Mine", "G", "", -50.2, -6.07], ["Rondonópolis Yard", "G", "", -54.64, -16.47], ["Rio Grande Port", "G", "", -52.1, -32.04],
      ["Ipatinga Works", "G", "", -42.54, -19.47],
    ],
  },
  {
    id: "us", iso: "840", cc: "US", bbox: [-125.0, 24.4, -66.8, 49.4], proj: "albers",
    ranges: ["ROCKY MOUNTAINS", "APPALACHIAN MTS.", "SIERRA NEVADA", "CASCADE RANGE"],
    mountains: [],
    carve: ["Denver", "Salt Lake City", "Atlanta", "Pittsburgh Works", "Albuquerque", "Boise", "Charlotte"],
    start: ["Chicago", "Detroit", "St. Louis"],
    places: [
      ["Washington", "C", "*", -77.04, 38.9], ["New York", "Y", "*", -74.0, 40.71], ["Los Angeles", "Y", "*", -118.24, 34.05],
      ["Chicago", "Y", "*", -87.63, 41.88], ["Houston", "Y", "*", -95.37, 29.76], ["Dallas", "T", "*", -96.8, 32.78],
      ["Atlanta", "Y", "*", -84.39, 33.75], ["Miami", "Y", "*", -80.19, 25.76], ["Seattle", "T", "*", -122.33, 47.61],
      ["San Francisco", "Y", "*", -122.42, 37.77], ["Denver", "T", "*", -104.99, 39.74], ["Boston", "T", "*", -71.06, 42.36],
      ["Phoenix", "T", "", -112.07, 33.45], ["Las Vegas", "R", "", -115.14, 36.17], ["San Diego", "V", "", -117.16, 32.72],
      ["Portland", "T", "", -122.68, 45.52], ["Salt Lake City", "T", "", -111.89, 40.76], ["Minneapolis", "T", "*", -93.27, 44.98],
      ["St. Louis", "T", "", -90.2, 38.63], ["Kansas City", "T", "", -94.58, 39.1], ["New Orleans", "T", "", -90.07, 29.95],
      ["Orlando", "R", "", -81.38, 28.54], ["Nashville", "V", "", -86.78, 36.16], ["Detroit", "T", "", -83.05, 42.33],
      ["Cincinnati", "V", "", -84.51, 39.1], ["Charlotte", "V", "", -80.84, 35.23], ["Jacksonville", "V", "", -81.66, 30.33],
      ["Memphis", "V", "", -90.05, 35.15], ["Oklahoma City", "V", "", -97.52, 35.47], ["San Antonio", "V", "", -98.49, 29.42],
      ["El Paso", "V", "", -106.49, 31.76], ["Albuquerque", "V", "", -106.65, 35.08], ["Boise", "V", "", -116.2, 43.62],
      ["Billings", "V", "", -108.5, 45.78], ["Fargo", "V", "", -96.79, 46.88], ["Omaha", "V", "", -95.93, 41.26],
      ["Niagara Falls", "R", "", -79.06, 43.09], ["Aspen", "P", "", -106.82, 39.19], ["Jackson Hole", "P", "", -110.76, 43.48],
      ["Lake Tahoe", "P", "", -120.0, 38.94], ["Flagstaff", "P", "", -111.65, 35.2], ["Spokane", "V", "", -117.43, 47.66],
      ["Fresno", "V", "", -119.79, 36.74], ["Amarillo", "V", "", -101.83, 35.22], ["Little Rock", "V", "", -92.29, 34.75],
      ["Birmingham", "V", "", -86.8, 33.52], ["Des Moines", "V", "", -93.62, 41.59], ["Albany", "V", "", -73.76, 42.65],
      ["Key West", "R", "", -81.78, 24.56], ["Rapid City", "V", "", -103.23, 44.08],
      ["Duluth Port", "G", "", -92.1, 46.79], ["Savannah Port", "G", "", -81.1, 32.08], ["Norfolk Port", "G", "", -76.29, 36.85],
      ["Corpus Christi Port", "G", "", -97.4, 27.8], ["Pittsburgh Works", "G", "", -79.99, 40.44], ["Gillette Mine", "G", "", -105.5, 44.29],
    ],
  },
];
