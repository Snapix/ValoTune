type Script = 'ta' | 'ml' | 'te' | 'hi';

const vowels: Record<Script, Record<string, string>> = {
  ta: { 'அ':'a','ஆ':'aa','இ':'i','ஈ':'ii','உ':'u','ஊ':'uu','எ':'e','ஏ':'ae','ஐ':'ai','ஒ':'o','ஓ':'oa','ஔ':'au' },
  ml: { 'അ':'a','ആ':'aa','ഇ':'i','ഈ':'ii','ഉ':'u','ഊ':'uu','ഋ':'ri','എ':'e','ഏ':'ee','ഐ':'ai','ഒ':'o','ഓ':'oa','ഔ':'au' },
  te: { 'అ':'a','ఆ':'aa','ఇ':'i','ఈ':'ii','ఉ':'u','ఊ':'uu','ఋ':'ri','ఎ':'e','ఏ':'ee','ఐ':'ai','ఒ':'o','ఓ':'oa','ఔ':'au' },
  hi: { 'अ':'a','आ':'aa','इ':'i','ई':'ii','उ':'u','ऊ':'uu','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au' }
};
const signs: Record<Script, Record<string, string>> = {
  ta: { 'ா':'aa','ி':'i','ீ':'ii','ு':'u','ூ':'uu','ெ':'e','ே':'ae','ை':'ai','ொ':'o','ோ':'oa','ௌ':'au' },
  ml: { 'ാ':'aa','ി':'i','ീ':'ii','ു':'u','ൂ':'uu','ൃ':'ri','െ':'e','േ':'ee','ൈ':'ai','ൊ':'o','ോ':'oa','ൌ':'au' },
  te: { 'ా':'aa','ి':'i','ీ':'ii','ు':'u','ూ':'uu','ృ':'ri','ె':'e','ే':'ee','ై':'ai','ొ':'o','ో':'oa','ౌ':'au' },
  hi: { 'ा':'aa','ि':'i','ी':'ii','ु':'u','ू':'uu','ृ':'ri','ॄ':'rii','े':'e','ै':'ai','ो':'o','ौ':'au' }
};
const consonants: Record<Script, Record<string, string>> = {
  ta: { 'க':'k','ங':'ng','ச':'ch','ஞ':'ny','ட':'t','ண':'n','த':'th','ந':'n','ப':'p','ம':'m','ய':'y','ர':'r','ல':'l','வ':'v','ழ':'zh','ள':'l','ற':'r','ன':'n','ஜ':'j','ஷ':'sh','ஸ':'s','ஹ':'h','ஃ':'h' },
  ml: { 'ക':'k','ഖ':'kh','ഗ':'g','ഘ':'gh','ങ':'ng','ച':'ch','ഛ':'chh','ജ':'j','ഝ':'jh','ഞ':'ny','ട':'t','ഠ':'th','ഡ':'d','ഢ':'dh','ണ':'n','ത':'th','ഥ':'th','ദ':'d','ധ':'dh','ന':'n','പ':'p','ഫ':'ph','ബ':'b','ഭ':'bh','മ':'m','യ':'y','ര':'r','റ':'r','ല':'l','ള':'l','ഴ':'zh','വ':'v','ശ':'sh','ഷ':'sh','സ':'s','ഹ':'h' },
  te: { 'క':'k','ఖ':'kh','గ':'g','ఘ':'gh','ఙ':'ng','చ':'ch','ఛ':'chh','జ':'j','ఝ':'jh','ఞ':'ny','ట':'t','ఠ':'th','డ':'d','ఢ':'dh','ణ':'n','త':'th','థ':'th','ద':'d','ధ':'dh','న':'n','ప':'p','ఫ':'ph','బ':'b','భ':'bh','మ':'m','య':'y','ర':'r','ఱ':'r','ల':'l','ళ':'l','వ':'v','శ':'sh','ష':'sh','స':'s','హ':'h' },
  hi: { 'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny','ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n','प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v','श':'sh','ष':'sh','स':'s','ह':'h','क़':'q','ख़':'kh','ग़':'gh','ज़':'z','ड़':'r','ढ़':'rh','फ़':'f' }
};
const virama: Record<Script, string> = { ta:'்', ml:'്', te:'్', hi:'्' };
const scriptRanges: Record<Script, RegExp> = {
  ta: /[\u0B80-\u0BFF]/,
  ml: /[\u0D00-\u0D7F]/,
  te: /[\u0C00-\u0C7F]/,
  hi: /[\u0900-\u097F]/
};

export function detectIndicScript(text: string): Script | null {
  for (const script of Object.keys(scriptRanges) as Script[]) if (scriptRanges[script].test(text)) return script;
  return null;
}

export function transliterateIndic(text: string): string {
  const script = detectIndicScript(text);
  if (!script) return '';
  const chars = Array.from(text.normalize('NFC'));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (consonants[script][ch]) {
      let syllable = consonants[script][ch];
      const next = chars[i + 1];
      if (next === virama[script]) { i++; }
      else if (next && signs[script][next] !== undefined) { syllable += signs[script][next]; i++; }
      else syllable += 'a';
      out += syllable;
    } else if (vowels[script][ch]) out += vowels[script][ch];
    else if (ch === 'ं' || ch === 'ं' || ch === 'ം' || ch === 'ం' || ch === 'ஂ') out += 'n';
    else if (ch === 'ः' || ch === 'ഃ' || ch === 'ః') out += 'h';
    else if (ch === 'ँ') out += 'n';
    else if (/^[\u200c\u200d\u093c\u0bcd\u0d4d\u0c4d]$/.test(ch)) { /* combining mark already handled */ }
    else out += ch;
  }
  if (script === 'ta') out = out.replace(/([aeiou])k([aeiou])/g, '$1g$2').replace(/nti(?=[aeiou\s.,!?;:'"’”)}\]]|$)/g, 'ndi');
  if (script === 'hi') out = out.replace(/([a-z])a(?=[\s.,!?;:'"’”)}\]])/gi, '$1');
  return out.replace(/\s{2,}/g, ' ').trim();
}
