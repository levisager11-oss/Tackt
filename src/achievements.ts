// The badges players earn on Toki. The same list is in toki.json (a test keeps them in step).

export interface Ach { id: string; name: string; name_de: string; description: string; description_de: string; icon: string; hidden?: boolean }

export const ACHIEVEMENTS: Ach[] = [
  // Getting around
  { id: "all-aboard", name: "All aboard", name_de: "Alle einsteigen", description: "Finish the guided first line in Luxembourg.", description_de: "Schliess die geführte erste Linie in Luxemburg ab.", icon: "🚂" },
  { id: "first-departure", name: "First departure", name_de: "Erste Abfahrt", description: "Earn your first star.", description_de: "Hol deinen ersten Stern.", icon: "🚆" },
  { id: "three-stars", name: "Right on time", name_de: "Pünktlich wie die Bahn", description: "Earn three stars in any country.", description_de: "Hol in einem Land drei Sterne.", icon: "⭐" },
  { id: "europe-pass", name: "Europe pass", name_de: "Europa-Pass", description: "Earn a star in all six European countries.", description_de: "Hol in allen sechs Ländern Europas einen Stern.", icon: "🇪🇺" },
  { id: "asia-pass", name: "Asia pass", name_de: "Asien-Pass", description: "Earn a star in Japan and India.", description_de: "Hol in Japan und Indien einen Stern.", icon: "🗾" },
  { id: "americas-pass", name: "Americas pass", name_de: "Amerika-Pass", description: "Earn a star in Brazil and the United States.", description_de: "Hol in Brasilien und den USA einen Stern.", icon: "🌎" },
  { id: "southern-pass", name: "Southern pass", name_de: "Süd-Pass", description: "Earn a star in South Africa and Australia.", description_de: "Hol in Südafrika und Australien einen Stern.", icon: "🧭" },
  { id: "world-tour", name: "World tour", name_de: "Weltreise", description: "Earn a star in all twelve countries.", description_de: "Hol in allen zwölf Ländern einen Stern.", icon: "🌍" },
  { id: "gold-standard", name: "Gold standard", name_de: "Goldstandard", description: "Earn three stars in all twelve countries.", description_de: "Hol in allen zwölf Ländern drei Sterne.", icon: "🏆" },
  // Doing it well
  { id: "on-the-dot", name: "On the dot", name_de: "Auf die Sekunde", description: "Carry 100 travellers in a day with 95% of them on time.", description_de: "Befördere an einem Tag 100 Fahrgäste, 95 % davon pünktlich.", icon: "⏱️" },
  { id: "rush-hour-hero", name: "Rush hour hero", name_de: "Held der Stosszeit", description: "Carry 300 travellers in a single day.", description_de: "Befördere 300 Fahrgäste an einem einzigen Tag.", icon: "🦸" },
  { id: "hard-yards", name: "Hard yards", name_de: "Harte Schule", description: "Earn a star on Hard.", description_de: "Hol einen Stern auf Schwer.", icon: "💪" },
  { id: "thousand-club", name: "Thousand club", name_de: "Tausender-Club", description: "Score 1,000 in an endless round.", description_de: "Erreiche 1000 Punkte in einer Endlos-Runde.", icon: "🎯" },
  { id: "five-thousand", name: "Grand network", name_de: "Grosses Netz", description: "Score 5,000 in an endless round.", description_de: "Erreiche 5000 Punkte in einer Endlos-Runde.", icon: "👑" },
  { id: "spotless", name: "Spotless record", name_de: "Weisse Weste", description: "Earn three stars with at least 90% on time.", description_de: "Hol drei Sterne mit mindestens 90 % Pünktlichkeit.", icon: "✨" },
  // Odd ones
  { id: "long-line", name: "The long way round", name_de: "Der lange Weg", description: "Run one line through 15 stations.", description_de: "Führ eine Linie über 15 Bahnhöfe.", icon: "🐍", hidden: true },
  { id: "stopping-service", name: "Stopping service", name_de: "Hält überall", description: "Earn a star using only Regio trains.", description_de: "Hol einen Stern nur mit Regiozügen.", icon: "🐢", hidden: true },
  { id: "through-the-alps", name: "Through the Alps", name_de: "Durch die Alpen", description: "Build a tunnel in Switzerland.", description_de: "Bau in der Schweiz einen Tunnel.", icon: "⛰️", hidden: true },
  { id: "island-hopper", name: "Island hopper", name_de: "Inselhüpfer", description: "Build a bridge across water.", description_de: "Bau eine Brücke über Wasser.", icon: "🌉", hidden: true },
  { id: "full-house", name: "Full house", name_de: "Volles Haus", description: "Have all eight lines running at once.", description_de: "Lass alle acht Linien gleichzeitig fahren.", icon: "🎨", hidden: true },
  { id: "heavy-haul", name: "Heavy haul", name_de: "Schwere Fracht", description: "Deliver 200 crates in one round.", description_de: "Liefere 200 Kisten in einer Runde.", icon: "📦", hidden: true },
  { id: "bullet", name: "Faster than weather", name_de: "Schneller als das Wetter", description: "Run three high-speed trains at once.", description_de: "Lass drei Hochgeschwindigkeitszüge gleichzeitig fahren.", icon: "🚄", hidden: true },
  { id: "cog-and-rack", name: "Cog and rack", name_de: "Zahn um Zahn", description: "Bring 50 travellers to the peaks in one round.", description_de: "Bring in einer Runde 50 Fahrgäste auf die Gipfel.", icon: "🚠", hidden: true },
  // Coming back
  { id: "daily-7", name: "Season ticket", name_de: "Abo", description: "Play the daily challenge on seven days.", description_de: "Spiel die tägliche Aufgabe an sieben Tagen.", icon: "📅" },
  { id: "ten-thousand", name: "Ten thousand journeys", name_de: "Zehntausend Fahrten", description: "Carry 10,000 travellers in total.", description_de: "Befördere insgesamt 10'000 Fahrgäste.", icon: "🎫" },
  { id: "fleet-100", name: "Fleet of a hundred", name_de: "Hundert Züge", description: "Put 100 trains into service in total.", description_de: "Setz insgesamt 100 Züge ein.", icon: "🚉" },
  { id: "regular", name: "Regular", name_de: "Stammgast", description: "Finish 25 rounds.", description_de: "Beende 25 Runden.", icon: "☕" },
  // New in 2.0
  { id: "ferry-tale", name: "Ferry tale", name_de: "Fährmann", description: "Take trains across the water by ferry 50 times in one round.", description_de: "Bring in einer Runde 50-mal Züge per Fähre übers Wasser.", icon: "⛴️" },
  { id: "far-and-wide", name: "Far and wide", name_de: "Weit und breit", description: "Earn a star in Norway, Java and Argentina.", description_de: "Hol in Norwegen, Java und Argentinien einen Stern.", icon: "🗺️" },
  { id: "on-the-map", name: "On the map", name_de: "Auf der Karte", description: "Publish one of your networks on Toki.", description_de: "Veröffentliche eines deiner Netze auf Toki.", icon: "📌" },
];
