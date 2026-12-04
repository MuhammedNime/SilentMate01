export interface CuratedGameEntry {
  id: string;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  category: 'brilliancy' | 'checkmate' | 'world_championship' | 'tactical';
  pgn: string;
}

export const CURATED_GAMES: CuratedGameEntry[] = [
  {
    id: 'opera_game_1858',
    titleEn: 'The Opera Game — Paul Morphy',
    titleAr: 'مباراة الأوبرا — بول مورفي',
    subtitleEn: 'Paris Opera House · 1858 · 17 Moves',
    subtitleAr: 'دار أوبرا باريس · 1858 · 17 نقلة',
    category: 'brilliancy',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[Round "?"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[WhiteElo "2690"]
[BlackElo "2100"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'legall_mate_miniature',
    titleEn: "Légal's Checkmate Sacrifice",
    titleAr: 'تضحية ليغال القاتلة',
    subtitleEn: 'Classic Tactical Miniature · 7 Moves',
    subtitleAr: 'مباراة تكتيكية سريعة · 7 نقلات',
    category: 'checkmate',
    pgn: `[Event "Paris Cafe Miniature"]
[Site "Paris FRA"]
[Date "1750.01.01"]
[Round "1"]
[White "Sire de Legal"]
[Black "Saint Brie"]
[WhiteElo "2400"]
[BlackElo "2050"]
[Result "1-0"]
[ECO "C41"]
[Opening "Philidor Defense: Legal Trap"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`,
  },
  {
    id: 'byrne_fischer_1956',
    titleEn: 'Game of the Century — Bobby Fischer',
    titleAr: 'مباراة القرن — بوبي فيشر',
    subtitleEn: 'Rosenwald Memorial · 1956 · Queen Sacrifice',
    subtitleAr: 'بطولة روزنوولد · 1956 · تضحية بالوزير',
    category: 'brilliancy',
    pgn: `[Event "Third Rosenwald Trophy"]
[Site "New York, NY USA"]
[Date "1956.10.17"]
[Round "8"]
[White "Donald Byrne"]
[Black "Robert James Fischer"]
[WhiteElo "2510"]
[BlackElo "2480"]
[Result "0-1"]
[ECO "D97"]
[Opening "Grunfeld Defense"]

1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2# 0-1`,
  },
  {
    id: 'kasparov_immortal_1999',
    titleEn: "Kasparov's Immortal — Wijk aan Zee",
    titleAr: 'خالد كاسباروف — فايك آن زي',
    subtitleEn: 'Corus Tournament · 1999 · Rook Sacrifices',
    subtitleAr: 'بطولة كوروس · 1999 · تضحية مزدوجة بالرخ',
    category: 'world_championship',
    pgn: `[Event "Hoogovens Group A"]
[Site "Wijk aan Zee NED"]
[Date "1999.01.20"]
[Round "4"]
[White "Garry Kasparov"]
[Black "Veselin Topalov"]
[WhiteElo "2812"]
[BlackElo "2700"]
[Result "1-0"]
[ECO "B07"]
[Opening "Pirc Defense"]

1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7 1-0`,
  },
  {
    id: 'evergreen_game_1852',
    titleEn: 'The Evergreen Game — Anderssen',
    titleAr: 'المباراة الدائمة الخضرة — أندرسن',
    subtitleEn: 'Berlin · 1852 · King Hunt Finale',
    subtitleAr: 'برلين · 1852 · مطاردة الملك',
    category: 'brilliancy',
    pgn: `[Event "Berlin Casual"]
[Site "Berlin GER"]
[Date "1852.01.01"]
[Round "?"]
[White "Adolf Anderssen"]
[Black "Jean Dufresne"]
[WhiteElo "2600"]
[BlackElo "2380"]
[Result "1-0"]
[ECO "C52"]
[Opening "Evans Gambit"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7# 1-0`,
  },
  {
    id: 'deep_blue_kasparov_g6',
    titleEn: 'Deep Blue vs Kasparov (Game 6)',
    titleAr: 'ديب بلو ضد كاسباروف (الجولة 6)',
    subtitleEn: 'Philadelphia · 1997 · Caro-Kann Trap',
    subtitleAr: 'فيلادلفيا · 1997 · فخ دفاع كارو كان',
    category: 'world_championship',
    pgn: `[Event "IBM Man-Machine Match"]
[Site "New York, NY USA"]
[Date "1997.05.11"]
[Round "6"]
[White "Deep Blue"]
[Black "Garry Kasparov"]
[WhiteElo "2780"]
[BlackElo "2795"]
[Result "1-0"]
[ECO "B17"]
[Opening "Caro-Kann Defense: Steinitz Variation"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Ng5 Ngf6 6. Bd3 e6 7. N1f3 h6 8. Nxe6 Qe7 9. O-O fxe6 10. Bg6+ Kd8 11. Bf4 b5 12. a4 Bb7 13. Re1 Nd5 14. Bg3 Kc8 15. axb5 cxb5 16. Qd3 Bc6 17. Bf5 exf5 18. Rxe7 Bxe7 19. c4 1-0`,
  },
  {
    id: 'immortal_zugzwang_1923',
    titleEn: 'Immortal Zugzwang Game',
    titleAr: 'مباراة التزوغزوانغ الخالدة',
    subtitleEn: 'Copenhagen · 1923 · Nimzowitsch Masterpiece',
    subtitleAr: 'كوبنهاغن · 1923 · تحفة نيمزوفيتش',
    category: 'tactical',
    pgn: `[Event "Copenhagen"]
[Site "Copenhagen DEN"]
[Date "1923.03.10"]
[Round "6"]
[White "Friedrich Saemisch"]
[Black "Aron Nimzowitsch"]
[WhiteElo "2520"]
[BlackElo "2630"]
[Result "0-1"]
[ECO "E18"]
[Opening "Queen's Indian Defense"]

1. d4 Nf6 2. c4 e6 3. Nf3 b6 4. g3 Bb7 5. Bg2 Be7 6. Nc3 O-O 7. O-O d5 8. Ne5 c6 9. cxd5 cxd5 10. Bf4 a6 11. Rc1 b5 12. Qb3 Nc6 13. Nxc6 Bxc6 14. h3 Qd7 15. Kh2 Nh5 16. Bd2 f5 17. Qd1 b4 18. Nb1 Bb5 19. Rg1 Bd6 20. e4 fxe4 21. Qxh5 Rxf2 22. Qg5 Raf8 23. Kh1 R8f5 24. Qe3 Bd3 25. Rce1 h6 0-1`,
  },
  {
    id: 'rothenstein_tactical_finish',
    titleEn: 'Smothered Mate Tactical Study',
    titleAr: 'مناورة كش مات المخنوق',
    subtitleEn: 'Short Tactical Video Ideal · 14 Moves',
    subtitleAr: 'مثالي للفيديو القصير · 14 نقلة',
    category: 'checkmate',
    pgn: `[Event "SilentMate Tactical Showcase"]
[Site "Studio Archive"]
[Date "2024.06.15"]
[Round "1"]
[White "Master White"]
[Black "Challenger Black"]
[WhiteElo "2540"]
[BlackElo "2480"]
[Result "1-0"]
[ECO "C55"]
[Opening "Italian Game: Two Knights Defense"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nb4 9. Qe4 c6 10. a3 Na6 11. d4 Nc7 12. Qxe5+ Kf7 13. Nxd5 cxd5 14. Bxd5+ Nxd5 15. Bg5 Qd6 16. Qxd6 Bxd6 17. O-O-O 1-0`,
  },
  {
    id: 'immortal_game_1851',
    titleEn: 'The Immortal Game — Anderssen vs Kieseritzky',
    titleAr: 'المباراة الخالدة — أندرسن ضد كيزيريتسكي',
    subtitleEn: 'London · 1851 · Double Rook & Queen Sacrifice',
    subtitleAr: 'لندن · 1851 · تضحية بالرخين والوزير',
    category: 'brilliancy',
    pgn: `[Event "London Casual"]
[Site "London ENG"]
[Date "1851.06.21"]
[Round "?"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[WhiteElo "2600"]
[BlackElo "2520"]
[Result "1-0"]
[ECO "C33"]
[Opening "King's Gambit Accepted: Bishop's Gambit"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
  {
    id: 'tal_botvinnik_1960_g6',
    titleEn: 'Tal vs Botvinnik (Game 6) — The Wizard of Riga',
    titleAr: 'ميخائيل تال ضد بوتفنيك (الجولة 6)',
    subtitleEn: 'World Championship · 1960 · Legendary Knight Sacrifice',
    subtitleAr: 'بطولة العالم · 1960 · تضحية تال الأسطورية',
    category: 'world_championship',
    pgn: `[Event "World Championship"]
[Site "Moscow URS"]
[Date "1960.03.26"]
[Round "6"]
[White "Mikhail Botvinnik"]
[Black "Mikhail Tal"]
[WhiteElo "2720"]
[BlackElo "2740"]
[Result "0-1"]
[ECO "E69"]
[Opening "King's Indian Defense: Fianchetto Variation"]

1. c4 Nf6 2. Nf3 g6 3. g3 Bg7 4. Bg2 O-O 5. d4 d6 6. Nc3 Nbd7 7. O-O e5 8. e4 c6 9. h3 Qb6 10. d5 cxd5 11. cxd5 Nc5 12. Ne1 Bd7 13. Nd3 Nxd3 14. Qxd3 Rfc8 15. Rb1 Nh5 16. Be3 Qb4 17. Qe2 Rc4 18. Rfc1 Rac8 19. Kh2 f5 20. exf5 Bxf5 21. Ra1 Nf4 22. gxf4 exf4 23. Bd2 Qxb2 24. Rab1 f3 25. Rxb2 fxe2 26. Rb3 Rd4 27. Be1 Be5+ 28. Kg1 Bf4 29. Nxe2 Rxc1 30. Nxd4 Rxe1+ 31. Bf1 Be4 32. Ne2 Be5 33. f4 Bf6 34. Rxb7 Bxd5 35. Rc7 Bxa2 36. Rxa7 Bc4 37. Ra8+ Kf7 38. Ra7+ Ke6 39. Ra3 d5 40. Kf2 Bh4+ 41. Kg2 Kd6 42. Ng3 Bxg3 43. Bxc4 dxc4 44. Kxg3 Kd5 45. Ra7 c3 46. Rc7 Kd4 0-1`,
  },
  {
    id: 'reti_alekhine_1925',
    titleEn: 'Réti vs Alekhine — Baden-Baden Brilliancy',
    titleAr: 'ريتي ضد أليخين — رائعة بادن بادن',
    subtitleEn: 'Baden-Baden · 1925 · Tactical Combination',
    subtitleAr: 'بادن بادن · 1925 · مناورة تكتيكية مذهلة',
    category: 'tactical',
    pgn: `[Event "Baden-Baden"]
[Site "Baden-Baden GER"]
[Date "1925.04.24"]
[Round "8"]
[White "Richard Reti"]
[Black "Alexander Alekhine"]
[WhiteElo "2610"]
[BlackElo "2740"]
[Result "0-1"]
[ECO "A00"]
[Opening "King's Fianchetto Opening"]

1. g3 e5 2. Nf3 e4 3. Nd4 d5 4. d3 exd3 5. Qxd3 Nf6 6. Bg2 Bb4+ 7. Bd2 Bxd2+ 8. Nxd2 O-O 9. c4 Na6 10. cxd5 Nb4 11. Qc4 Nbxd5 12. N2b3 c6 13. O-O Re8 14. Rfd1 Bg4 15. Rd2 Qc8 16. Nc5 Bh3 17. Bf3 Bg4 18. Bg2 Bh3 19. Bf3 Bg4 20. Bh1 h5 21. b4 a6 22. Rc1 h4 23. a4 hxg3 24. hxg3 Qc7 25. b5 axb5 26. axb5 Re3 27. Nf3 cxb5 28. Qxb5 Nc3 29. Qxb7 Qxb7 30. Nxb7 Nxe2+ 31. Kh2 Ne4 32. Rc4 Nxf2 33. Bg2 Be6 34. Rcc2 Ng4+ 35. Kh3 Ne5+ 36. Kh2 Rxf3 37. Rxe2 Ng4+ 38. Kh3 Ne3+ 39. Kh2 Nxc2 40. Bxf3 Nd4 0-1`,
  },
  {
    id: 'fischer_spassky_1972_g6',
    titleEn: 'Fischer vs Spassky (Game 6) — Reykjavik 1972',
    titleAr: 'بوبي فيشر ضد سباسكي (الجولة 6) — ريكيافيك',
    subtitleEn: 'World Championship · 1972 · Strategic Masterpiece',
    subtitleAr: 'بطولة العالم · 1972 · تحفة استراتيجية',
    category: 'world_championship',
    pgn: `[Event "World Championship"]
[Site "Reykjavik ISL"]
[Date "1972.07.23"]
[Round "6"]
[White "Robert James Fischer"]
[Black "Boris Spassky"]
[WhiteElo "2785"]
[BlackElo "2660"]
[Result "1-0"]
[ECO "D59"]
[Opening "Queen's Gambit Declined: Tartakower"]

1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6 12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5 16. O-O Ra7 17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4 21. f4 Qe7 22. e5 Rb8 23. Bc4 Kh8 24. Qh3 Nf8 25. b3 a5 26. f5 exf5 27. Rxf5 Nh7 28. Rcf1 Qd8 29. Qg3 Re7 30. h4 Rbb7 31. e6 Rbc7 32. Qe5 Qe8 33. a4 Qd8 34. R1f2 Qe8 35. R2f3 Qd8 36. Bd3 Qe8 37. Qe4 Nf6 38. Rxf6 gxf6 39. Rxf6 Kg8 40. Bc4 Kh8 41. Qf4 1-0`,
  },
  {
    id: 'karpov_kasparov_1985_g16',
    titleEn: 'Karpov vs Kasparov (Game 16) — Octopus Knight',
    titleAr: 'كاربوف ضد كاسباروف (الجولة 16) — حصان الأخطبوط',
    subtitleEn: 'World Championship · 1985 · Moscow Brilliancy',
    subtitleAr: 'بطولة العالم · 1985 · موسكو',
    category: 'world_championship',
    pgn: `[Event "World Championship"]
[Site "Moscow URS"]
[Date "1985.10.15"]
[Round "16"]
[White "Anatoly Karpov"]
[Black "Garry Kasparov"]
[WhiteElo "2720"]
[BlackElo "2700"]
[Result "0-1"]
[ECO "B44"]
[Opening "Sicilian Defense: Taimanov Variation"]

1. e4 c5 2. Nf3 e6 3. d4 cxd4 4. Nxd4 Nc6 5. Nb5 d6 6. c4 Nf6 7. N1c3 a6 8. Na3 d5 9. cxd5 exd5 10. exd5 Nb4 11. Be2 Bc5 12. O-O O-O 13. Bf3 Bf5 14. Bg5 Re8 15. Qd2 b5 16. Rad1 Nd3 17. Nab1 h6 18. Bh4 b4 19. Na4 Bd6 20. Bg3 Rc8 21. b3 g5 22. Bxd6 Qxd6 23. g3 Nd7 24. Bg2 Qf6 25. a3 a5 26. axb4 axb4 27. Qa2 Bg6 28. d6 g4 29. Qd2 Kg7 30. f3 Qxd6 31. fxg4 Qd4+ 32. Kh1 Nf6 33. Rf4 Ne4 34. Qxd3 Nf2+ 35. Rxf2 Bxd3 36. Rfd2 Qe3 37. Rxd3 Rc1 38. Nb2 Qf2 39. Nd2 Rxd1+ 40. Nxd1 Re1+ 0-1`,
  },
  {
    id: 'carlsen_karjakin_2016_tb4',
    titleEn: 'Carlsen vs Karjakin — World Championship Checkmate',
    titleAr: 'ماغنوس كارلسن ضد كارياكن — كش مات بطولة العالم',
    subtitleEn: 'New York · 2016 · Iconic Qh6+! Queen Sacrifice',
    subtitleAr: 'نيويورك · 2016 · تضحية الوزير الشهيرة Qh6+!',
    category: 'checkmate',
    pgn: `[Event "World Championship Rapid Tiebreak"]
[Site "New York, NY USA"]
[Date "2016.11.30"]
[Round "4"]
[White "Magnus Carlsen"]
[Black "Sergey Karjakin"]
[WhiteElo "2853"]
[BlackElo "2772"]
[Result "1-0"]
[ECO "B54"]
[Opening "Sicilian Defense: Prins Variation"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. f3 e5 6. Nb3 Be7 7. c4 a5 8. Be3 a4 9. Nc1 O-O 10. Nc3 Qa5 11. Qd2 Na6 12. Be2 Nc5 13. O-O Bd7 14. Rb1 Rfc8 15. b4 axb3 16. axb3 Qd8 17. Nd3 Ne6 18. Nb4 Bc6 19. Rfd1 h5 20. Bf1 h4 21. Qf2 Nd7 22. g3 Ra3 23. Bh3 Rca8 24. Nc2 R3a6 25. Nb4 Ra5 26. Nc2 b6 27. Rd2 Qc7 28. Rbd1 Bf8 29. gxh4 Nf4 30. Bxf4 exf4 31. Bxd7 Qxd7 32. Nb4 Ra3 33. Nxc6 Qxc6 34. Nb5 Rxb3 35. Nd4 Qxc4 36. Nxb3 Qxb3 37. Qe2 Be7 38. Kg2 Qe6 39. h5 Ra3 40. Rd3 Ra2 41. R3d2 Ra3 42. Rd3 Ra7 43. Rd5 Rc7 44. Qd2 Qf6 45. Rf5 Qh4 46. Rc1 Ra7 47. Qxf4 Ra2+ 48. Kh1 Qf2 49. Rc8+ Kh7 50. Qh6+ 1-0`,
  },
];
