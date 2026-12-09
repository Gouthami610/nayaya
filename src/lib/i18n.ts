import { SupportedLang } from '../data/legalCorpus';

export const LANGUAGE_OPTIONS: { code: SupportedLang; label: string; nativeLabel: string; bcp47: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', bcp47: 'en-IN' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు', bcp47: 'te-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', bcp47: 'hi-IN' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', bcp47: 'kn-IN' },
];

export interface UiCopy {
  brand: string;
  navHome: string;
  navAsk: string;
  navMarketplace: string;
  navDocs: string;
  navRights: string;
  navResearch: string;
  navArchitecture: string;
  signIn: string;
  profile: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  actionsHeading: string;
  action1Title: string;
  action1Desc: string;
  action2Title: string;
  action2Desc: string;
  action3Title: string;
  action3Desc: string;
  action4Title: string;
  action4Desc: string;
  action5Title: string;
  action5Desc: string;
  action6Title: string;
  action6Desc: string;
  emergencyHeading: string;
  emergencyDisclaimer: string;
  notEmergencyNotice: string;
}

export const UI_TRANSLATIONS: Record<SupportedLang, UiCopy> = {
  en: {
    brand: 'NyayaSahaya',
    navHome: 'Home',
    navAsk: 'Legal Help',
    navMarketplace: 'Find Legal Aid',
    navDocs: 'Documents',
    navRights: 'Rights & Aid',
    navResearch: 'Research Lab',
    navArchitecture: 'Architecture',
    signIn: 'Sign In',
    profile: 'My Profile',
    heroTitle: 'Your Rights. Your Voice. Your Justice.',
    heroSubtitle: 'Understand your legal rights, book verified legal aid or counsel safely, and take informed next steps.',
    heroPrimaryCta: 'Ask a Legal Question',
    heroSecondaryCta: 'Speak Your Question',
    actionsHeading: 'How would you like to begin?',
    action1Title: 'Ask a Legal Question',
    action1Desc: 'Type your question in simple words and get answers grounded in verified Indian laws.',
    action2Title: 'Speak Your Question',
    action2Desc: 'Use your voice in Telugu, Hindi, Kannada, or English and listen to the answer aloud.',
    action3Title: 'Upload Legal Documents',
    action3Desc: 'Upload an FIR copy, court notice, or screenshot to understand what it means simply.',
    action4Title: 'Understand My Rights',
    action4Desc: 'Explore plain-language guides on maintenance, residence, custody, and dowry laws.',
    action5Title: 'Find & Book Legal Help',
    action5Desc: 'Discover free NALSA/DLSA legal aid or private advocates and book a safe consultation.',
    action6Title: 'Nearby Legal Aid Map',
    action6Desc: 'View verified DLSA offices and Sakhi One Stop Centres with strict privacy controls.',
    emergencyHeading: 'Immediate Emergency & Verified Women’s Helplines',
    emergencyDisclaimer:
      'Important Notice: This platform provides educational legal information and service coordination. It is NOT an emergency response service and does not replace a qualified lawyer, police station, or court.',
    notEmergencyNotice: 'Not an emergency response service · For immediate physical danger call 112 or 181',
  },
  te: {
    brand: 'NyayaSahaya',
    navHome: 'హోమ్',
    navAsk: 'న్యాయ సహాయం',
    navMarketplace: 'సలహా బుకింగ్',
    navDocs: 'పత్రాలు',
    navRights: 'హక్కులు & సహాయం',
    navResearch: 'పరిశోధన',
    navArchitecture: 'డేటాబేస్ & నిర్మాణం',
    signIn: 'సైన్ ఇన్',
    profile: 'నా ప్రొఫైల్',
    heroTitle: 'మీ హక్కులు. మీ గొంతు. మీ న్యాయం.',
    heroSubtitle: 'మీ చట్టపరమైన హక్కులను సులభంగా తెలుసుకోండి, అందుబాటులో ఉన్న సహాయాన్ని పొందండి మరియు తదుపరి అడుగులు వేయండి.',
    heroPrimaryCta: 'చట్టపరమైన ప్రశ్న అడగండి',
    heroSecondaryCta: 'మీ ప్రశ్నను మాట్లాడండి',
    actionsHeading: 'మీరు ఎలా ప్రారంభించాలనుకుంటున్నారు?',
    action1Title: 'చట్టపరమైన ప్రశ్న అడగండి',
    action1Desc: 'సరళమైన భాషలో మీ ప్రశ్నను టైప్ చేసి భారతీయ చట్టాల ఆధారంగా సమాధానం పొందండి.',
    action2Title: 'మీ ప్రశ్నను మాట్లాడండి',
    action2Desc: 'తెలుగు, హిందీ, కన్నడ లేదా ఆంగ్లంలో మాట్లాడి సమాధానాన్ని వినండి.',
    action3Title: 'చట్టపరమైన పత్రాలను అప్‌లోడ్ చేయండి',
    action3Desc: 'FIR కాపీ, కోర్టు నోటీసు లేదా స్క్రీన్‌షాట్ అప్‌లోడ్ చేసి సులభంగా అర్థం చేసుకోండి.',
    action4Title: 'నా హక్కులను అర్థం చేసుకోండి',
    action4Desc: 'భరణం, నివాస హక్కు, పిల్లల కస్టడీ మరియు వరకట్న నిషేధ చట్టాలను తెలుసుకోండి.',
    action5Title: 'న్యాయ సహాయం కనుగొనండి',
    action5Desc: 'మీ రాష్ట్రం మరియు జిల్లాలో ఉచిత NALSA / DLSA న్యాయ సహాయ కేంద్రాలను కనుగొనండి.',
    action6Title: 'మహిళల హక్కుల గురించి తెలుసుకోండి',
    action6Desc: 'గృహ హింస నిరోధక చట్టం మరియు చట్టపరమైన రక్షణల గురించి చదవండి.',
    emergencyHeading: 'తక్షణ అత్యవసర & ధృవీకరించబడిన మహిళా హెల్ప్‌లైన్‌లు',
    emergencyDisclaimer:
      'ముఖ్య గమనిక: ఈ వేదిక చట్టపరమైన సమాచారం మాత్రమే అందిస్తుంది. ఇది అత్యవసర సేవ కాదు మరియు న్యాయవాది లేదా కోర్టుకు ప్రత్యామ్నాయం కాదు.',
    notEmergencyNotice: 'అత్యవసర సేవ కాదు · తక్షణ ప్రమాదంలో 112 లేదా 181 కు కాల్ చేయండి',
  },
  hi: {
    brand: 'NyayaSahaya',
    navHome: 'होम',
    navAsk: 'कानूनी सहायता',
    navMarketplace: 'वकील व मदद खोजें',
    navDocs: 'दस्तावेज़',
    navRights: 'अधिकार और मदद',
    navResearch: 'शोध लैब',
    navArchitecture: 'डेटाबेस',
    signIn: 'साइन इन',
    profile: 'मेरी प्रोफ़ाइल',
    heroTitle: 'आपके अधिकार. आपकी आवाज़. आपका न्याय.',
    heroSubtitle: 'अपने कानूनी अधिकारों को सरल भाषा में समझें, उपलब्ध सहायता खोजें और सही अगला कदम उठाएं।',
    heroPrimaryCta: 'कानूनी प्रश्न पूछें',
    heroSecondaryCta: 'बोलकर प्रश्न पूछें',
    actionsHeading: 'आप कैसे शुरुआत करना चाहेंगी?',
    action1Title: 'कानूनी प्रश्न पूछें',
    action1Desc: 'सरल शब्दों में अपना प्रश्न लिखें और भारतीय कानूनों पर आधारित उत्तर प्राप्त करें।',
    action2Title: 'बोलकर प्रश्न पूछें',
    action2Desc: 'तेलुगु, हिंदी, कन्नड़ या अंग्रेज़ी में बोलकर पूछें और उत्तर सुनें।',
    action3Title: 'कानूनी दस्तावेज़ अपलोड करें',
    action3Desc: 'FIR कॉपी, कोर्ट नोटिस या स्क्रीनशॉट अपलोड करें और सरल अर्थ समझें।',
    action4Title: 'मेरे अधिकार समझें',
    action4Desc: 'भरण-पोषण, निवास अधिकार, बाल संरक्षण और दहेज कानून सरल भाषा में पढ़ें।',
    action5Title: 'कानूनी सहायता खोजें',
    action5Desc: 'अपने राज्य और जिले में मुफ्त NALSA / DLSA कानूनी सहायता केंद्र खोजें।',
    action6Title: 'महिलाओं के अधिकार जानें',
    action6Desc: 'घरेलू हिंसा अधिनियम और कानूनी सुरक्षा प्रावधानों के बारे में जानें।',
    emergencyHeading: 'तत्काल आपातकालीन एवं सत्यापित महिला हेल्पलाइन',
    emergencyDisclaimer:
      'महत्वपूर्ण सूचना: यह मंच शैक्षिक कानूनी जानकारी प्रदान करता है। यह आपातकालीन सेवा नहीं है और वकील या न्यायालय का विकल्प नहीं है।',
    notEmergencyNotice: 'आपातकालीन सेवा नहीं · तत्काल खतरे में 112 या 181 पर कॉल करें',
  },
  kn: {
    brand: 'NyayaSahaya',
    navHome: 'ಮುಖಪುಟ',
    navAsk: 'ಕಾನೂನು ನೆರವು',
    navMarketplace: 'ನೆರವು ಬುಕಿಂಗ್',
    navDocs: 'ದಾಖಲೆಗಳು',
    navRights: 'ಹಕ್ಕುಗಳು & ನೆರವು',
    navResearch: 'ಸಂಶೋಧನೆ',
    navArchitecture: 'ಡೇಟಾಬೇಸ್',
    signIn: 'ಸೈನ್ ಇನ್',
    profile: 'ನನ್ನ ಪ್ರೊಫೈಲ್',
    heroTitle: 'ನಿಮ್ಮ ಹಕ್ಕುಗಳು. ನಿಮ್ಮ ಧ್ವನಿ. ನಿಮ್ಮ ನ್ಯಾಯ.',
    heroSubtitle: 'ನಿಮ್ಮ ಕಾನೂನು ಹಕ್ಕುಗಳನ್ನು ಸರಳವಾಗಿ ತಿಳಿಯಿರಿ, ಲಭ್ಯವಿರುವ ನೆರವನ್ನು ಪಡೆಯಿರಿ ಮತ್ತು ಮುಂದಿನ ಹೆಜ್ಜೆ ಇಡಿ.',
    heroPrimaryCta: 'ಕಾನೂನು ಪ್ರಶ್ನೆ ಕೇಳಿ',
    heroSecondaryCta: 'ಮಾತನಾಡಿ ಪ್ರಶ್ನೆ ಕೇಳಿ',
    actionsHeading: 'ನೀವು ಹೇಗೆ ಪ್ರಾರಂಭಿಸಲು ಬಯಸುತ್ತೀರಿ?',
    action1Title: 'ಕಾನೂನು ಪ್ರಶ್ನೆ ಕೇಳಿ',
    action1Desc: 'ಸರಳ ಪದಗಳಲ್ಲಿ ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಟೈಪ್ ಮಾಡಿ ಭಾರತೀಯ ಕಾನೂನುಗಳ ಆಧಾರದ ಉತ್ತರ ಪಡೆಯಿರಿ.',
    action2Title: 'ಮಾತನಾಡಿ ಪ್ರಶ್ನೆ ಕೇಳಿ',
    action2Desc: 'ತೆಲುಗು, ಹಿಂದಿ, ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತನಾಡಿ ಉತ್ತರವನ್ನು ಕೇಳಿಸಿಕೊಳ್ಳಿ.',
    action3Title: 'ಕಾನೂನು ದಾಖಲೆಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
    action3Desc: 'FIR ಪ್ರತಿ, ನ್ಯಾಯಾಲಯದ ನೋಟಿಸ್ ಅಥವಾ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ ಸರಳವಾಗಿ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಿ.',
    action4Title: 'ನನ್ನ ಹಕ್ಕುಗಳನ್ನು ತಿಳಿಯಿರಿ',
    action4Desc: 'ಜೀವನಾಂಶ, ವಾಸದ ಹಕ್ಕು, ಮಕ್ಕಳ ಕಸ್ಟಡಿ ಮತ್ತು ವರದಕ್ಷಿಣೆ ನಿಷೇಧ ಕಾನೂನುಗಳನ್ನು ತಿಳಿಯಿರಿ.',
    action5Title: 'ಕಾನೂನು ನೆರವು ಹುಡುಕಿ',
    action5Desc: 'ನಿಮ್ಮ ರಾಜ್ಯ ಮತ್ತು ಜಿಲ್ಲೆಯಲ್ಲಿ ಉಚಿತ NALSA / DLSA ಕಾನೂನು ಸೇವಾ ಕೇಂದ್ರಗಳನ್ನು ಹುಡುಕಿ.',
    action6Title: 'ಮಹಿಳೆಯರ ಹಕ್ಕುಗಳ ಬಗ್ಗೆ ತಿಳಿಯಿರಿ',
    action6Desc: 'ಕೌಟುಂಬಿಕ ದೌರ್ಜನ್ಯ ತಡೆ ಕಾಯ್ದೆ ಮತ್ತು ಕಾನೂನು ರಕ್ಷಣೆಗಳ ಬಗ್ಗೆ ಓದಿ.',
    emergencyHeading: 'ತುರ್ತು ಮತ್ತು ಪರಿಶೀಲಿಸಿದ ಮಹಿಳಾ ಸಹಾಯವಾಣಿಗಳು',
    emergencyDisclaimer:
      'ಪ್ರಮುಖ ಸೂಚನೆ: ಈ ವೇದಿಕೆಯು ಕಾನೂನು ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ನೀಡುತ್ತದೆ. ಇದು ತುರ್ತು ಸೇವೆಯಲ್ಲ ಮತ್ತು ವಕೀಲರು ಅಥವಾ ನ್ಯಾಯಾಲಯಕ್ಕೆ ಪರ್ಯಾಯವಲ್ಲ.',
    notEmergencyNotice: 'ತುರ್ತು ಸೇವೆಯಲ್ಲ · ತಕ್ಷಣದ ಅಪಾಯದಲ್ಲಿ 112 ಅಥವಾ 181 ಗೆ ಕರೆ ಮಾಡಿ',
  },
};
