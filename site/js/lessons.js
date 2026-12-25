// Grammar lessons. Examples must be sentences from content/paragraphs.yaml, so they have audio.
(() => {
  "use strict";
  const L = (globalThis.Lukija = globalThis.Lukija || {});
  L.LESSONS = [
    {
      id: "vowels", title: "Vowel harmony",
      text: ["Finnish endings come in pairs, such as -ssa and -ssä. The vowels in the word decide which one you use.",
        "If the word has a, o or u, use the ending with a, o or u. If it has only ä, ö, y, e or i, use the ending with ä, ö or y. In a compound word, only the last part counts."],
      table: [["Word", "Has a, o, u?", "In…"], ["talo (house)", "yes", "talossa"], ["metsä (forest)", "no", "metsässä"], ["Helsinki", "no", "Helsingissä"]],
      examples: ["Me tapaamme usein kahvilassa.", "Odotan bussia pysäkillä."],
      exercises: [
        { q: "in the car: auto + …", options: ["autossa", "autossä"], answer: "autossa", why: "auto has a, u and o." },
        { q: "in the forest: metsä + …", options: ["metsässa", "metsässä"], answer: "metsässä", why: "metsä has only e and ä." },
        { q: "in the shop: kauppa → …", options: ["kaupassa", "kaupassä"], answer: "kaupassa", why: "kauppa has a and u." },
      ],
    },
    {
      id: "present", title: "Present tense",
      text: ["The verb ending shows who is doing it, so minä, sinä, me and te are often left out: \"Juon kahvia\" already means \"I drink coffee\".",
        "Finnish has no separate future tense. The present covers both \"I go\" and \"I will go\"."],
      table: [["Person", "Ending", "puhua (to speak)"], ["minä (I)", "-n", "puhun"], ["sinä (you)", "-t", "puhut"], ["hän (he, she)", "long vowel", "puhuu"],
        ["me (we)", "-mme", "puhumme"], ["te (you, plural)", "-tte", "puhutte"], ["he (they)", "-vat / -vät", "puhuvat"]],
      examples: ["Hän asuu Turussa ja opiskelee musiikkia.", "Me tapaamme usein kahvilassa.", "Opiskelen suomea joka päivä."],
      exercises: [
        { q: "Minä … suomea. (puhua)", answer: "puhun", why: "minä takes -n." },
        { q: "He … Turussa. (asua)", answer: "asuvat", why: "he takes -vat or -vät. asua has a and u, so -vat." },
        { q: "Me … kahvia. (juoda, stem juo-)", answer: "juomme", why: "me takes -mme." },
      ],
    },
    {
      id: "olla", title: "Olla: to be",
      text: ["Olla is irregular and very common, so it's worth learning by heart.",
        "Finnish has no words for \"a\" or \"the\", so \"Sauna on lämmin\" can mean \"The sauna is warm\"."],
      table: [["Person", "olla"], ["minä", "olen"], ["sinä", "olet"], ["hän / se", "on"], ["me", "olemme"], ["te", "olette"], ["he", "ovat"]],
      examples: ["Sauna on lämmin ja hiljainen.", "Suomessa kirjastot ovat ilmaisia.", "Tänään on kylmä päivä."],
      exercises: [
        { q: "Minä … väsynyt. (I am tired.)", options: ["on", "olen", "olet"], answer: "olen", why: "minä olen." },
        { q: "Bussi … myöhässä. (The bus is late.)", options: ["on", "ovat", "olen"], answer: "on", why: "One thing takes on." },
        { q: "Sanat … pitkiä. (The words are long.)", options: ["on", "ovat", "olemme"], answer: "ovat", why: "Several things take ovat." },
      ],
    },
    {
      id: "negative", title: "Saying no: en, et, ei",
      text: ["To say \"not\", Finnish uses a small verb that changes with the person. The main verb then loses its personal ending.",
        "Take the minä form and drop the -n: puhun → en puhu."],
      table: [["Person", "Not", "puhua"], ["minä", "en", "en puhu"], ["sinä", "et", "et puhu"], ["hän", "ei", "ei puhu"], ["me", "emme", "emme puhu"], ["te", "ette", "ette puhu"], ["he", "eivät", "eivät puhu"]],
      examples: ["Joskus en ymmärrä mitään."],
      exercises: [
        { q: "Minä … puhu ruotsia. (I don't speak Swedish.)", options: ["ei", "en", "et"], answer: "en", why: "minä takes en." },
        { q: "Hän ei … kahvia. (juoda, minä juon)", options: ["juo", "juon", "juoda"], answer: "juo", why: "Drop the -n from juon." },
        { q: "He … ole kotona. (They aren't at home.)", answer: "eivät", why: "he takes eivät." },
      ],
    },
    {
      id: "have", title: "I have: minulla on",
      text: ["Finnish has no verb for \"to have\". You say \"on me is\": minulla on.",
        "The verb is always on, whoever has the thing. For \"don't have\", use ei ole, and the thing goes into the partitive: Minulla ei ole autoa."],
      table: [["English", "Finnish"], ["I have", "minulla on"], ["you have", "sinulla on"], ["he or she has", "hänellä on"], ["we have", "meillä on"], ["you have (plural)", "teillä on"], ["they have", "heillä on"]],
      examples: ["Minulla on ystävä, jonka nimi on Aino."],
      exercises: [
        { q: "… on koira. (I have a dog.)", options: ["Minä", "Minulla", "Minun"], answer: "Minulla", why: "The owner takes -lla." },
        { q: "Meillä … kissa. (We have a cat.)", options: ["on", "olemme", "ovat"], answer: "on", why: "It is always on." },
        { q: "Minulla ei ole … (auto: I don't have a car.)", options: ["auto", "autoa", "auton"], answer: "autoa", why: "With ei ole, the thing is in the partitive." },
      ],
    },
    {
      id: "places", title: "Place endings",
      text: ["Where English uses in, from, to, on and at, Finnish adds an ending. There are two sets: inside places, and surfaces or open areas.",
        "Some words simply use one set by habit: Turussa (in Turku), but Tampereella (in Tampere)."],
      table: [["", "Where?", "Where from?", "Where to?"], ["Inside", "-ssa / -ssä: talossa", "-sta / -stä: talosta", "long vowel + n: taloon"], ["On, at", "-lla / -llä: pöydällä", "-lta / -ltä: pöydältä", "-lle: pöydälle"]],
      examples: ["Menen kauppaan iltapäivällä.", "Kassalla on pitkä jono.", "Heitän vettä kiukaalle.", "Hän asuu Turussa ja opiskelee musiikkia."],
      exercises: [
        { q: "Asun … (I live in Finland.)", options: ["Suomessa", "Suomesta", "Suomeen"], answer: "Suomessa", why: "Where? takes -ssa." },
        { q: "Menen … (I go into the sauna.)", options: ["saunassa", "saunasta", "saunaan"], answer: "saunaan", why: "Where to? takes a long vowel + n." },
        { q: "Kirja on … (The book is on the table.)", options: ["pöydällä", "pöydälle", "pöydältä"], answer: "pöydällä", why: "On a surface takes -llä." },
      ],
    },
    {
      id: "object", title: "Object and partitive",
      text: ["The thing you act on usually takes an ending. For one whole thing, finished, use -n: Juon kahvin (I drink the whole coffee).",
        "Use the partitive (-a / -ä, -ta / -tä) for some of something, for an ongoing action, and after a negative: Juon kahvia (I drink some coffee). Numbers from two up also take the partitive singular: kaksi kahvia."],
      table: [["Meaning", "Form", "Example"], ["the whole thing", "-n", "Ostan leivän."], ["some of it", "partitive", "Ostan leipää."], ["not", "partitive", "En osta leipää."], ["after a number", "partitive", "viisi minuuttia"]],
      examples: ["Keitän ensin kahvia.", "Juon kahvin hitaasti ja katson ulos.", "Ostan leipää, maitoa ja omenoita.", "Bussi on viisi minuuttia myöhässä."],
      exercises: [
        { q: "Juon … (I drink some milk.)", options: ["maito", "maitoa", "maidon"], answer: "maitoa", why: "Some of it takes the partitive." },
        { q: "En osta … (I'm not buying the car.)", options: ["autoa", "auton", "auto"], answer: "autoa", why: "A negative always takes the partitive." },
        { q: "kolme … (three books)", options: ["kirjat", "kirjaa", "kirjan"], answer: "kirjaa", why: "Numbers from two up take the partitive singular." },
      ],
    },
    {
      id: "gradation", title: "Consonant gradation",
      text: ["The letters k, p and t often weaken in the middle of a word when an ending closes the last syllable. This is why kauppa becomes kaupassa.",
        "Endings that keep the syllable open keep the strong form: kauppaan. You'll learn most of these by seeing them often."],
      table: [["Strong → weak", "Basic form", "With an ending"], ["kk → k", "kukka (flower)", "kukan"], ["pp → p", "kauppa (shop)", "kaupassa"], ["tt → t", "katto (roof)", "katolla"], ["t → d", "pöytä (table)", "pöydällä"], ["p → v", "leipä (bread)", "leivän"], ["nk → ng", "Helsinki", "Helsingissä"], ["k → nothing", "jalka (foot)", "jalan"]],
      examples: ["Menen kauppaan iltapäivällä.", "Syön sen leivän kanssa.", "Hän asuu Turussa ja opiskelee musiikkia."],
      exercises: [
        { q: "in Helsinki", options: ["Helsinkissä", "Helsingissä"], answer: "Helsingissä", why: "nk weakens to ng." },
        { q: "in the shop (kauppa)", options: ["kauppassa", "kaupassa"], answer: "kaupassa", why: "pp weakens to p before -ssa." },
        { q: "on the table (pöytä)", answer: "pöydällä", why: "t weakens to d." },
      ],
    },
  ];
})();
