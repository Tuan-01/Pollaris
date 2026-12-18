/**
 * Small dictionary filter for English and Vietnamese. It stops casual abuse, not determined evasion; members can
 * report whatever gets through (UC12).
 *
 * Vietnamese words are listed with their diacritics only: without them most are ordinary words ("lon" is a can).
 * Words with a common innocent meaning ("dick", "cock", "oc cho" = walnut) are left out on purpose.
 */
const BANNED_WORDS = [
  // English
  'fuck', 'fucks', 'fucked', 'fucker', 'fuckers', 'fucking', 'motherfucker', 'motherfuckers', 'motherfucking',
  'shit', 'shits', 'shitty', 'bullshit', 'bitch', 'bitches', 'asshole', 'assholes', 'cunt', 'cunts',
  'dickhead', 'dickheads', 'whore', 'whores', 'slut', 'sluts', 'nigger', 'niggers', 'nigga', 'niggas',
  'faggot', 'faggots',
  // Vietnamese
  'địt', 'đụ', 'đéo', 'lồn', 'cặc', 'buồi', 'con đĩ', 'con phò', 'đồ chó đẻ', 'thằng chó', 'đm', 'đmm', 'đcm',
  'vcl', 'clgt',
];

const SEPARATOR = '[\\s\\p{P}\\p{S}]{1,3}';

/** Matches the word with stretched letters ("fuuuck"), or fully spelled out ("f.u.c.k", "f u c k"). */
function toPattern(word: string): string {
  const letters = [...word.replace(/ /g, '')];
  const plain = word
    .split(' ')
    .map((part) => [...part].map((letter) => `${letter}+`).join(''))
    .join('\\s+');
  // Two letters are too few to spell out: "50 đ, m..." is a price followed by a word.
  return letters.length < 3 ? plain : `${plain}|${letters.join(SEPARATOR)}`;
}

/** Whole words only, so "Scunthorpe" or "cocktail" never match. */
const PROFANITY = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:${BANNED_WORDS.map(toPattern).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
  'u',
);

/** Unifies composed/decomposed and full-width characters, case, look-alike letters and invisible characters. */
function normalize(text: string): string {
  return text.normalize('NFKC').replace(/\p{Cf}/gu, '').toLowerCase().replace(/ð/g, 'đ');
}

export function containsProfanity(text: string): boolean {
  return PROFANITY.test(normalize(text));
}
