/**
 * Wikimedia Commons photos used by Uniroad, with the credit the licence requires.
 *
 * GENERATED — do not edit by hand. Author, licence and the file page come from the Commons
 * API, never from memory, because the licence requires them to travel with the image. The
 * `phase` field says which collector chose the file: phase 1 was
 * [`fetch-commons-photos.mjs`](../../../scripts/fetch-commons-photos.mjs), phase 2 is the
 * pipeline's licence-gated collector (`python3 -m pipeline.run --stage photos`). The seed and
 * the importer both refuse to use a photo that is on disk without a credit here.
 */
export type CommonsPhoto = {
  slug: string;
  file: string;
  url: string;
  author: string;
  license: string;
  licenseUrl: string;
  filePage: string;
  width: number;
  height: number;
  /** 1 = the hand-run phase-1 search; 2 = the pipeline's licence-gated collector. */
  phase: 1 | 2;
};

export const commonsPhotos: CommonsPhoto[] = [
  {
    "slug": "delft-university-of-technology",
    "file": "delft-university-of-technology-1.jpg",
    "url": "/images/universities/delft-university-of-technology-1.jpg",
    "author": "Steven Lek",
    "license": "Public domain",
    "licenseUrl": "https://commons.wikimedia.org/wiki/File:Technopolis_Delft_2010.JPG",
    "filePage": "https://commons.wikimedia.org/wiki/File:Technopolis_Delft_2010.JPG",
    "width": 1280,
    "height": 960,
    "phase": 1
  },
  {
    "slug": "delft-university-of-technology",
    "file": "delft-university-of-technology-2.jpg",
    "url": "/images/universities/delft-university-of-technology-2.jpg",
    "author": "Vera de Kok",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Free_Palestine_encampment_at_TU_Delft_2024-06-01.jpg",
    "width": 1280,
    "height": 960,
    "phase": 1
  },
  {
    "slug": "delft-university-of-technology",
    "file": "delft-university-of-technology-3.jpg",
    "url": "/images/universities/delft-university-of-technology-3.jpg",
    "author": "Nol Aders",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:TU-Delft-Bibl-1.jpg",
    "width": 1280,
    "height": 768,
    "phase": 2
  },
  {
    "slug": "delft-university-of-technology",
    "file": "delft-university-of-technology-4.jpg",
    "url": "/images/universities/delft-university-of-technology-4.jpg",
    "author": "M8scho",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Mekel_Park_-_Campus_Delft_University_of_Technology_01.jpg",
    "width": 1280,
    "height": 853,
    "phase": 2
  },
  {
    "slug": "eindhoven-university-of-technology",
    "file": "eindhoven-university-of-technology-1.jpg",
    "url": "/images/universities/eindhoven-university-of-technology-1.jpg",
    "author": "Arno van den Tillaart from Eindhoven, Netherlands",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:TU_Eindhoven.jpg",
    "width": 1280,
    "height": 960,
    "phase": 2
  },
  {
    "slug": "eindhoven-university-of-technology",
    "file": "eindhoven-university-of-technology-2.jpg",
    "url": "/images/universities/eindhoven-university-of-technology-2.jpg",
    "author": "A. C. Santacruz",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Luna_Eindhoven.jpg",
    "width": 1280,
    "height": 576,
    "phase": 2
  },
  {
    "slug": "heidelberg-university",
    "file": "heidelberg-university-1.jpg",
    "url": "/images/universities/heidelberg-university-1.jpg",
    "author": "Jan Beckendorf",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Heidelberg_Universit%C3%A4tsbibliothek_2003.jpg",
    "width": 1280,
    "height": 1040,
    "phase": 1
  },
  {
    "slug": "heidelberg-university",
    "file": "heidelberg-university-2.jpg",
    "url": "/images/universities/heidelberg-university-2.jpg",
    "author": "Rainer Ebert from Heidelberg, Germany",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Heidelberg_University_Library.jpg",
    "width": 1280,
    "height": 1707,
    "phase": 1
  },
  {
    "slug": "rwth-aachen-university",
    "file": "rwth-aachen-university-1.jpg",
    "url": "/images/universities/rwth-aachen-university-1.jpg",
    "author": "א (Aleph)",
    "license": "CC BY-SA 2.5",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.5",
    "filePage": "https://commons.wikimedia.org/wiki/File:RWTH_Aachen_Hauptgeb%C3%A4ude.jpg",
    "width": 1280,
    "height": 853,
    "phase": 1
  },
  {
    "slug": "rwth-aachen-university",
    "file": "rwth-aachen-university-2.jpg",
    "url": "/images/universities/rwth-aachen-university-2.jpg",
    "author": "Euku : ⇄",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:RWTH_Aachen,_Hauptgeb%C3%A4ude,_Ausschnitt_der_Gedenktafel.jpg",
    "width": 1280,
    "height": 1707,
    "phase": 1
  },
  {
    "slug": "technical-university-of-munich",
    "file": "technical-university-of-munich-1.jpg",
    "url": "/images/universities/technical-university-of-munich-1.jpg",
    "author": "Maximilian Dörrbecker ( Chumwa )",
    "license": "CC BY-SA 2.5",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.5",
    "filePage": "https://commons.wikimedia.org/wiki/File:M%C3%BCnchen_-_TU_M%C3%BCnchen_(Luftbild).jpg",
    "width": 1280,
    "height": 893,
    "phase": 1
  },
  {
    "slug": "technical-university-of-munich",
    "file": "technical-university-of-munich-2.jpg",
    "url": "/images/universities/technical-university-of-munich-2.jpg",
    "author": "Diego Delso",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Comedor_de_la_Universidad_T%C3%A9cnica_de_M%C3%BAnich_para_estudios_medi%C3%A1ticos,_Riesstr._44,_M%C3%BAnich,_Alemania_2012-04-28,_DD_03.JPG",
    "width": 1280,
    "height": 719,
    "phase": 1
  },
  {
    "slug": "university-of-amsterdam",
    "file": "university-of-amsterdam-1.jpg",
    "url": "/images/universities/university-of-amsterdam-1.jpg",
    "author": "C messier",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:University_of_Amsterdam_235_2094.jpg",
    "width": 1280,
    "height": 1012,
    "phase": 1
  },
  {
    "slug": "university-of-amsterdam",
    "file": "university-of-amsterdam-2.jpg",
    "url": "/images/universities/university-of-amsterdam-2.jpg",
    "author": "Txllxt TxllxT",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:Amsterdam_-_Kloveniersburgwal_-_View_NNE_along_Buildings_of_the_University_of_Amsterdam_(Law_faculty,_Social_Sciences,_Philosophy).jpg",
    "width": 1280,
    "height": 853,
    "phase": 1
  },
  {
    "slug": "university-of-amsterdam",
    "file": "university-of-amsterdam-3.jpg",
    "url": "/images/universities/university-of-amsterdam-3.jpg",
    "author": "C messier",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "filePage": "https://commons.wikimedia.org/wiki/File:University_of_Amsterdam_235_2094.jpg",
    "width": 1280,
    "height": 1012,
    "phase": 2
  },
  {
    "slug": "university-of-amsterdam",
    "file": "university-of-amsterdam-4.jpg",
    "url": "/images/universities/university-of-amsterdam-4.jpg",
    "author": "Fons Heijnsbroek",
    "license": "CC0",
    "licenseUrl": "http://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "filePage": "https://commons.wikimedia.org/wiki/File:A_view_over_the_concrete_bow_of_the_foot_and_bicycle_bridge,_and_the_university_campus_on_Roeterseiland,_Amsterdam;_high_resolution_image_by_FotoDutch_in_June_2013..jpg",
    "width": 1280,
    "height": 960,
    "phase": 2
  }
];
