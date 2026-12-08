/* Pilgrim's Path: content that is not questions.
   Themes, the chapter tier pattern, keepsake passages (KJV, public domain) and the books of the Bible. */
(function () {
  "use strict";

  // Chapter themes. Non-review chapters cycle through THEME_ORDER; every fifth chapter is a review.
  const THEMES = {
    creation:  { title: "In the Beginning",            blurb: "Creation, Eden, Noah and Babel" },
    nativity:  { title: "The Coming of Jesus",         blurb: "The birth of Jesus and John the Baptist" },
    patriarchs:{ title: "The Patriarchs",              blurb: "Abraham, Isaac, Jacob and Joseph" },
    ministry:  { title: "Miracles and Ministry",       blurb: "Jesus' miracles and his disciples" },
    exodus:    { title: "Out of Egypt",                blurb: "Moses, the plagues and the wilderness" },
    parables:  { title: "Parables and Teaching",       blurb: "The parables and the Sermon on the Mount" },
    kings:     { title: "Kings and Kingdoms",          blurb: "Samuel, Saul, David, Solomon and Elijah" },
    passion:   { title: "The Cross and the Empty Tomb", blurb: "Holy Week, the resurrection and ascension" },
    promised:  { title: "The Promised Land",           blurb: "Joshua, the judges and Ruth" },
    poetry:    { title: "Psalms and Wisdom",           blurb: "Job, Psalms, Proverbs and Ecclesiastes" },
    prophets:  { title: "The Prophets",                blurb: "Isaiah, Daniel, Jonah, Esther and the exile" },
    church:    { title: "The Early Church",            blurb: "Acts, Paul's letters and Revelation" }
  };

  // Best-known themes first, as the spec asks.
  const THEME_ORDER = [
    "creation", "nativity", "patriarchs", "ministry",
    "exodus", "parables", "kings", "passion",
    "promised", "poetry", "prophets", "church"
  ];

  // The authored 15-round sawtooth (spec: Difficulty).
  const ROUND_PATTERN = ["G","G","S","G","S","S","H","G","S","S","H","S","H","S","V"];
  // Review chapters use only Gentle and Steady rounds.
  const REVIEW_PATTERN = ["G","G","S","G","S","S","S","G","S","S","S","G","S","S","S"];

  const TIERS = {
    G: { name: "Gentle",    goal: 6, two: 8, three: 10, mix: [4,4,2,0,0], helpN: 2 },
    S: { name: "Steady",    goal: 7, two: 9, three: 10, mix: [2,3,3,2,0], helpN: 3 },
    H: { name: "Hard",      goal: 7, two: 9, three: 10, mix: [0,2,3,3,2], helpN: 5 },
    V: { name: "Very Hard", goal: 7, two: 9, three: 10, mix: [0,0,2,4,4], helpN: 7 }
  };

  // Format staircase: the chapter number (1-based) where each format first appears.
  const FORMAT_INTRO = { mc: 1, tf: 2, book: 3, who: 4, order: 6, chap: 8 };

  const FORMAT_INFO = {
    mc:    { name: "Multiple choice", how: "Read the question and tap one of the four answers." },
    tf:    { name: "True or false",   how: "Decide whether the statement is true or false, then tap your answer." },
    book:  { name: "Which book?",     how: "Tap the book of the Bible where this event or saying is found." },
    who:   { name: "Who said it?",    how: "Tap the person who spoke these words." },
    order: { name: "Put in order",    how: "Tap the three events in the order they happened. Tap 'Start again' to clear your choices." },
    chap:  { name: "Which chapter?",  how: "Tap the chapter or psalm number where this passage is found." }
  };

  const TOTAL_CHAPTERS = 1000; // 15,000 levels

  // Keepsake passages (King James Version, public domain).
  const PASSAGES = {
    creation:  { ref: "Genesis 1:1",  text: "In the beginning God created the heaven and the earth." },
    nativity:  { ref: "John 3:16",    text: "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life." },
    patriarchs:{ ref: "Joshua 1:9",   text: "Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest." },
    ministry:  { ref: "Philippians 4:13", text: "I can do all things through Christ which strengtheneth me." },
    exodus:    { ref: "Isaiah 40:31", text: "But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint." },
    parables:  { ref: "Matthew 5:9",  text: "Blessed are the peacemakers: for they shall be called the children of God." },
    kings:     { ref: "Micah 6:8",    text: "He hath shewed thee, O man, what is good; and what doth the LORD require of thee, but to do justly, and to love mercy, and to walk humbly with thy God?" },
    passion:   { ref: "Revelation 21:4", text: "And God shall wipe away all tears from their eyes; and there shall be no more death, neither sorrow, nor crying, neither shall there be any more pain: for the former things are passed away." },
    promised:  { ref: "Proverbs 3:5", text: "Trust in the LORD with all thine heart; and lean not unto thine own understanding." },
    poetry:    { ref: "Psalm 23:1",   text: "The LORD is my shepherd; I shall not want." },
    prophets:  { ref: "Lamentations 3:22-23", text: "It is of the LORD's mercies that we are not consumed, because his compassions fail not. They are new every morning: great is thy faithfulness." },
    church:    { ref: "1 Corinthians 13:13", text: "And now abideth faith, hope, charity, these three; but the greatest of these is charity." },
    review: [
      { ref: "Psalm 119:105", text: "Thy word is a lamp unto my feet, and a light unto my path." },
      { ref: "Hebrews 11:1",  text: "Now faith is the substance of things hoped for, the evidence of things not seen." },
      { ref: "Romans 8:28",   text: "And we know that all things work together for good to them that love God, to them who are the called according to his purpose." },
      { ref: "Psalm 46:10",   text: "Be still, and know that I am God." }
    ]
  };

  const BOOKS_OT = ["Genesis","Exodus","Leviticus","Numbers","Deuteronomy","Joshua","Judges","Ruth","1 Samuel","2 Samuel","1 Kings","2 Kings","1 Chronicles","2 Chronicles","Ezra","Nehemiah","Esther","Job","Psalms","Proverbs","Ecclesiastes","Song of Solomon","Isaiah","Jeremiah","Lamentations","Ezekiel","Daniel","Hosea","Joel","Amos","Obadiah","Jonah","Micah","Nahum","Habakkuk","Zephaniah","Haggai","Zechariah","Malachi"];
  const BOOKS_NT = ["Matthew","Mark","Luke","John","Acts","Romans","1 Corinthians","2 Corinthians","Galatians","Ephesians","Philippians","Colossians","1 Thessalonians","2 Thessalonians","1 Timothy","2 Timothy","Titus","Philemon","Hebrews","James","1 Peter","2 Peter","1 John","2 John","3 John","Jude","Revelation"];

  window.PP_CONTENT = {
    THEMES, THEME_ORDER, ROUND_PATTERN, REVIEW_PATTERN, TIERS,
    FORMAT_INTRO, FORMAT_INFO, TOTAL_CHAPTERS, PASSAGES, BOOKS_OT, BOOKS_NT
  };
})();
