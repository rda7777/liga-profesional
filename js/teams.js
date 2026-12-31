// Equipos de la Liga Profesional 2027 (IDs de ESPN).
// base = puntos y partidos de 2025 + 2026 para la tabla de promedios 2027
// (2025: El Gráfico; 2026: fase regular de Apertura + Clausura según ESPN).
// Los ascendidos arrancan de cero (sólo cuentan las temporadas en Primera).
export const SEASON = 2027;
// q = búsqueda de noticias en Google News.
export const TEAMS = {
  "5":     { name: "Boca Juniors",            short: "Boca",            base: [125, 64], q: '"Boca Juniors" OR Xeneize', col: ["#0033a0", "#ffcc00"], kw: ["Boca", "Xeneize"], neg: [] },
  "16":    { name: "River Plate",             short: "River",           base: [108, 64], q: '"River Plate"', col: ["#ffffff", "#e30613"], kw: ["River"], neg: ["River Plate de Uruguay"] },
  "15":    { name: "Racing Club",             short: "Racing",          base: [89, 64],  q: '"Racing Club"', col: ["#6cace4", "#ffffff"], kw: ["Racing", "Academia"], neg: ["Racing de Córdoba", "Racing (Córdoba)", "Racing de Montevideo", "Racing Club de Montevideo"] },
  "11":    { name: "Independiente",           short: "Independiente",   base: [94, 64],  q: '"Independiente" Rojo fútbol', col: ["#e30613", "#ffffff"], kw: ["Independiente", "Rojo de Avellaneda"], neg: ["Rivadavia", "Independiente del Valle", "Independiente Medellín", "Independiente Santa Fe", "Independiente Petrolero"] },
  "18":    { name: "San Lorenzo",             short: "San Lorenzo",     base: [92, 64],  q: '"San Lorenzo" fútbol', col: ["#003a8c", "#d50032"], kw: ["San Lorenzo", "Ciclón"], neg: [] },
  "21":    { name: "Vélez Sarsfield",         short: "Vélez",           base: [96, 64],  q: '"Vélez Sarsfield"', col: ["#ffffff", "#1d4fa0"], kw: ["Vélez", "Fortín"], neg: [] },
  "10":    { name: "Huracán",                 short: "Huracán",         base: [91, 64],  q: '"Huracán" fútbol Parque Patricios', col: ["#ffffff", "#e30613"], kw: ["Huracán", "Globo"], neg: ["Huracán Las Heras", "Huracán de Tres Arroyos", "Huracán de Comodoro"] },
  "3":     { name: "Argentinos Juniors",      short: "Argentinos",      base: [117, 64], q: '"Argentinos Juniors"', col: ["#e30613", "#ffffff"], kw: ["Argentinos", "Bicho"], neg: [] },
  "17":    { name: "Rosario Central",         short: "Rosario Central", base: [128, 64], q: '"Rosario Central" OR Canalla', col: ["#003a8c", "#ffd200"], kw: ["Rosario Central", "Canalla"], neg: [] },
  "14":    { name: "Newell's Old Boys",       short: "Newell's",        base: [71, 64],  q: '"Newell\'s" OR "Lepra rosarina"', col: ["#e30613", "#111111"], kw: ["Newell's", "Newells", "Lepra"], neg: ["Lepra mendocina"] },
  "12":    { name: "Lanús",                   short: "Lanús",           base: [100, 64], q: '"Lanús" fútbol', col: ["#7a1f2b", "#ffffff"], kw: ["Lanús", "Granate"], neg: [] },
  "19":    { name: "Talleres (Córdoba)",      short: "Talleres",        base: [73, 64],  q: '"Talleres" Córdoba fútbol', col: ["#0b2d6b", "#ffffff"], kw: ["Talleres"], neg: ["Talleres de Remedios", "Talleres (RE)"] },
  "4":     { name: "Belgrano (Córdoba)",      short: "Belgrano",        base: [86, 64],  q: '"Belgrano" Córdoba fútbol', col: ["#5bc2e7", "#ffffff"], kw: ["Belgrano", "Pirata"], neg: [] },
  "2975":  { name: "Instituto (Córdoba)",     short: "Instituto",       base: [89, 64],  q: '"Instituto" Córdoba fútbol', col: ["#e30613", "#ffffff"], kw: ["Instituto", "Gloria"], neg: [] },
  "8":     { name: "Estudiantes de La Plata", short: "Estudiantes (LP)",base: [89, 64],  q: '"Estudiantes de La Plata"', col: ["#e30613", "#ffffff"], kw: ["Estudiantes", "Pincha"], neg: ["Río Cuarto", "Caseros", "Estudiantes de Buenos Aires", "Estudiantes (BA)", "Estudiantes de Mérida", "Estudiantes (RC)"] },
  "9":     { name: "Gimnasia y Esgrima (LP)", short: "Gimnasia (LP)",   base: [95, 64],  q: '"Gimnasia" "La Plata" fútbol', col: ["#0b2d6b", "#ffffff"], kw: ["Gimnasia", "Lobo platense", "Tripero"], neg: ["Mendoza", "Jujuy", "Gimnasia (M)", "Gimnasia y Tiro", "Mza"] },
  "20":    { name: "Unión (Santa Fe)",        short: "Unión",           base: [81, 64],  q: '"Unión de Santa Fe" OR Tatengue', col: ["#e30613", "#ffffff"], kw: ["Unión", "Tatengue"], neg: ["Unión Europea", "Unión Industrial", "Unión de Sunchales", "Unión Española", "Unión La Calera", "Unión Cívica"] },
  "17702": { name: "Deportivo Riestra",       short: "Riestra",         base: [75, 64],  q: '"Deportivo Riestra"', col: ["#111111", "#ffffff"], kw: ["Riestra"], neg: [] },
  "10060": { name: "Barracas Central",        short: "Barracas",        base: [96, 64],  q: '"Barracas Central"', col: ["#e30613", "#ffffff"], kw: ["Barracas"], neg: [] },
  "8950":  { name: "Defensa y Justicia",      short: "Defensa",         base: [85, 64],  q: '"Defensa y Justicia"', col: ["#ffd200", "#007a3d"], kw: ["Defensa y Justicia", "Halcón de Varela"], neg: [] },
  "7764":  { name: "Platense",                short: "Platense",        base: [71, 64],  q: '"Platense" fútbol', col: ["#6b3a1f", "#ffffff"], kw: ["Platense", "Calamar"], neg: [] },
  "9744":  { name: "Independiente Rivadavia", short: "Ind. Rivadavia",  base: [100, 64], q: '"Independiente Rivadavia"', col: ["#003a8c", "#ffffff"], kw: ["Independiente Rivadavia", "Rivadavia", "Lepra mendocina"], neg: [] },
  "7767":  { name: "Tigre",                   short: "Tigre",           base: [88, 64],  q: '"Tigre" fútbol Victoria', col: ["#003a8c", "#e30613"], kw: ["Tigre", "Matador de Victoria"], neg: [] },
  "9785":  { name: "Atlético Tucumán",        short: "Atl. Tucumán",    base: [66, 64],  q: '"Atlético Tucumán"', col: ["#6cace4", "#ffffff"], kw: ["Atlético Tucumán", "Decano"], neg: [] },
  "11989": { name: "Central Córdoba (SdE)",   short: "Central Córdoba", base: [69, 64],  q: '"Central Córdoba" Santiago fútbol', col: ["#111111", "#ffffff"], kw: ["Central Córdoba", "Ferroviario"], neg: [] },
  "235":   { name: "Banfield",                short: "Banfield",        base: [68, 64],  q: '"Banfield" fútbol', col: ["#007a3d", "#ffffff"], kw: ["Banfield", "Taladro"], neg: [] },
  "10158": { name: "Sarmiento (Junín)",       short: "Sarmiento",       base: [75, 64],  q: '"Sarmiento de Junín"', col: ["#007a3d", "#ffffff"], kw: ["Sarmiento"], neg: [] },
  "11972": { name: "Gimnasia (Mendoza)",      short: "Gimnasia (M)",    base: [41, 32],  q: '"Gimnasia de Mendoza"', col: ["#111111", "#ffffff"], kw: ["Gimnasia de Mendoza", "Gimnasia (M)", "Gimnasia y Esgrima de Mendoza", "Lobo mendocino", "Gimnasia Mendoza"], neg: [] },
  "6756":  { name: "Godoy Cruz",              short: "Godoy Cruz",      base: [0, 0],    q: '"Godoy Cruz"', col: ["#1d4fa0", "#ffffff"], kw: ["Godoy Cruz", "Tomba", "Bodeguero"], neg: [] },
  "18260": { name: "Deportivo Madryn",        short: "Dep. Madryn",     base: [0, 0],    q: '"Deportivo Madryn"', col: ["#111111", "#ffffff"], kw: ["Deportivo Madryn", "Madryn", "Aurinegro"], neg: ["Guillermo Brown"] },
};

// Clubes sin escudo en ESPN: se usa el de FotMob
const LOGO_EXTRA = {
  "11927": "https://images.fotmob.com/image_resources/logo/teamlogo/213539.png", // Cipolletti
  "18328": "https://images.fotmob.com/image_resources/logo/teamlogo/739766.png", // San Martín de Formosa
  "22531": "https://images.fotmob.com/image_resources/logo/teamlogo/1618060.png", // Kimberley (Mar del Plata)
  "17748": "https://images.fotmob.com/image_resources/logo/teamlogo/568718.png", // Sol de América (Formosa)
  "17749": "https://images.fotmob.com/image_resources/logo/teamlogo/278653.png", // Defensores de Belgrano (Villa Ramallo)
  "131651": "https://images.fotmob.com/image_resources/logo/teamlogo/1723190.png", // Gimnasia y Esgrima (Chivilcoy)
  "131652": "https://images.fotmob.com/image_resources/logo/teamlogo/1442519.png", // Atenas (Río Cuarto)
};
export const logo = (id) => LOGO_EXTRA[id] || `https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`;
// Nombres de clubes que no están en TEAMS (Primera Nacional), se completan con los datos de ESPN
export const NAMES = {
  // Descendidos en 2026 (ya no están en TEAMS)
  "9739": "Aldosivi", "full9739": "Aldosivi",
  "19685": "Est. Río Cuarto", "full19685": "Estudiantes (Río Cuarto)",
  // Nombres que ESPN corta a 12 letras (Copa Argentina)
  "17748": "Sol de América", "full17748": "Sol de América (Formosa)",
  "17749": "Defensores (VR)", "full17749": "Defensores de Belgrano (Villa Ramallo)",
  "10054": "Excursionistas", "full10054": "Excursionistas",
  "131651": "Gimnasia (Chivilcoy)", "full131651": "Gimnasia y Esgrima (Chivilcoy)",
  "131652": "Atenas (RC)", "full131652": "Atenas (Río Cuarto)",
};
export const teamName = (id, fallback = "") => TEAMS[id]?.short || NAMES[id] || (fallback || "").trim() || "A confirmar";
