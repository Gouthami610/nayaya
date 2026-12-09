export type SupportedLang = 'en' | 'te' | 'hi' | 'kn';

export interface LegalKnowledgeDoc {
  id: string;
  title: string;
  actName: string;
  sectionRef: string;
  sourceType: 'Verified Statutory Provision' | 'Official Court Precedent' | 'Verified Legal Aid Resource';
  authority: string;
  officialUrl: string;
  topics: string[];
  authoritativeExcerpt: string;
  summary: string;
  plainLanguageExplanation: string;
  practicalRemedies: string[];
  keywords: string[];
}

export interface LegalAidResource {
  id: string;
  name: string;
  category: 'Emergency Helpline' | 'National Authority' | 'State Legal Services' | 'District Legal Services' | 'Women Support Center';
  state: string;
  district: string;
  helpline: string;
  website: string;
  services: string[];
  availability: string;
  verifiedSource: string;
}

export const LEGAL_CORPUS: LegalKnowledgeDoc[] = [
  {
    id: 'pwdva-2005-s3-s12',
    title: 'Protection of Women from Domestic Violence Act, 2005 — Sections 3 & 12',
    actName: 'Protection of Women from Domestic Violence Act, 2005 (PWDVA)',
    sectionRef: 'Sections 3, 12, 18, 19, 20, 22',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/2021',
    topics: ['domestic violence', 'protection order', 'residence', 'monetary relief', 'matrimonial home'],
    authoritativeExcerpt:
      'Section 3 defines domestic violence to encompass any act, omission, or conduct that harms or injures the health, safety, life, limb, or well-being—whether mental or physical—of an aggrieved person, including physical, sexual, verbal, emotional, and economic abuse or coercion for dowry. Section 12 entitles an aggrieved person or Protection Officer to present an application to a Magistrate seeking Protection Orders (Sec. 18), Residence Orders (Sec. 19), Monetary Relief (Sec. 20), Custody Orders (Sec. 21), and Compensation Orders (Sec. 22).',
    summary:
      'Defines domestic violence broadly under Section 3 to include physical, sexual, verbal, emotional, and economic abuse. Section 12 allows an aggrieved woman (or a Protection Officer on her behalf) to file an application before a Magistrate for Protection Orders (S.18), Residence Orders (S.19), Monetary Relief (S.20), Custody Orders (S.21), and Compensation (S.22).',
    plainLanguageExplanation:
      'Domestic violence is not limited to physical hitting. Threats, insults, controlling money, stopping you from entering your shared home, or pressuring you for dowry are also covered. You can apply to a Magistrate for an order stopping the abuse, ensuring you can stay safely in your matrimonial/shared household, and providing financial support.',
    practicalRemedies: [
      'Contact a Protection Officer, One Stop Centre (Sakhi), or Police to file a Domestic Incident Report (DIR).',
      'File a Section 12 application before the Judicial Magistrate First Class / Metropolitan Magistrate.',
      'Seek free legal representation through the District Legal Services Authority (DLSA).'
    ],
    keywords: ['domestic violence', 'abuse', 'husband', 'in-laws', 'protection order', 'shared household', 'residence', 'pwdva', 'monetary relief', 'economic abuse']
  },
  {
    id: 'pwdva-2005-s17-residence',
    title: 'Right to Reside in the Shared Household — Sections 17 & 19 PWDVA',
    actName: 'Protection of Women from Domestic Violence Act, 2005',
    sectionRef: 'Sections 17, 19 & 23',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/2021',
    topics: ['residence', 'matrimonial home', 'eviction', 'shared household'],
    authoritativeExcerpt:
      'Section 17(1): "Notwithstanding anything contained in any other law for the time being in force, every woman in a domestic relationship shall have the right to reside in the shared household, whether or not she has any right, title or beneficial interest in the same." Section 19 empowers the Magistrate to pass a residence order restraining respondents from dispossessing her or directing the respondent to secure the same level of alternate accommodation.',
    summary:
      'Section 17 guarantees every woman in a domestic relationship the right to reside in the shared household, whether or not she has any right, title, or beneficial interest in the property. Under Section 19, a Magistrate may pass a residence order restraining respondents from dispossessing her or directing alternative accommodation.',
    plainLanguageExplanation:
      'Even if the house is owned by your husband or his parents, you have a legal right to live in the shared household where you lived together as a family, and you cannot be thrown out without following the law.',
    practicalRemedies: [
      'Request an interim ex-parte residence order under Section 23 read with Section 19 of PWDVA if facing immediate eviction.',
      'If living in the same house is unsafe, ask the Magistrate to direct the respondent to arrange and pay for safe alternative accommodation.'
    ],
    keywords: ['matrimonial home', 'shared household', 'residence', 'house', 'eviction', 'thrown out', 'section 17', 'section 19']
  },
  {
    id: 'sc-satish-ahuja-2021',
    title: 'Satish Chander Ahuja v. Sneha Ahuja (2021) 1 SCC 414 — Shared Household Precedent',
    actName: 'Supreme Court of India Judgment',
    sectionRef: 'Judicial Interpretation of Section 2(s) & Section 17 PWDVA',
    sourceType: 'Official Court Precedent',
    authority: 'Supreme Court of India',
    officialUrl: 'https://main.sci.gov.in/',
    topics: ['matrimonial home', 'shared household', 'in-laws property', 'residence'],
    authoritativeExcerpt:
      'A three-judge Bench of the Supreme Court overruled S.R. Batra v. Taruna Batra (2007) and held that the definition of "shared household" under Section 2(s) of the PWDVA is not restricted to property owned or tenanted by the husband; it includes premises owned by the husband’s parents or relatives where the aggrieved woman lived in a domestic relationship with some degree of permanency, while balancing civil property remedies.',
    summary:
      'A three-judge bench of the Supreme Court overruled S.R. Batra v. Taruna Batra and held that a "shared household" under Section 2(s) PWDVA includes a house owned by the husband’s parents or relatives if the aggrieved woman lived there in a domestic relationship with some permanency.',
    plainLanguageExplanation:
      'The Supreme Court clarified that a married woman can claim her right of residence in a house owned by her in-laws if she genuinely lived there as her domestic home, subject to balanced evaluation by the civil or magistrate court.',
    practicalRemedies: [
      'Document proof of residence (Aadhaar, utility bills, ration card, school records, correspondence) at the shared household address.',
      'Present this precedent through a legal aid advocate when defending against eviction suits.'
    ],
    keywords: ['satish chander ahuja', 'shared household', 'in-laws house', 'matrimonial home', 'supreme court', 'residence']
  },
  {
    id: 'dowry-prohibition-act-1961',
    title: 'Dowry Prohibition Act, 1961 — Sections 3, 4 & 6',
    actName: 'Dowry Prohibition Act, 1961',
    sectionRef: 'Sections 3, 4 & 6',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/1680',
    topics: ['dowry', 'harassment', 'stridhan', 'demand for dowry'],
    authoritativeExcerpt:
      'Section 3 prescribes punishment for giving or taking dowry. Section 4 criminalizes demanding, directly or indirectly, any dowry from the parents or other relatives or guardian of a bride or bridegroom. Section 6 mandates that where any dowry is received by any person other than the woman in connection with whose marriage it is given, that person shall transfer it to the woman within the prescribed period and hold it in trust for her until transfer.',
    summary:
      'Section 3 penalizes giving or taking dowry. Section 4 penalizes demanding dowry directly or indirectly from the parents or relatives of a bride or bridegroom. Section 6 mandates that any dowry received by any person other than the woman must be transferred to the woman and held in trust for her.',
    plainLanguageExplanation:
      'Demanding money, gold, vehicles, or gifts from you or your parents before, during, or after marriage is a criminal offence. Gifts and valuables belonging to you (Stridhan) remain your property, and keeping them unlawfully is prohibited.',
    practicalRemedies: [
      'Preserve messages, call logs, bank transfers, and gift lists as supporting evidence.',
      'Approach the nearest Police Station (Women Police Station / Mahila Thana), Dowry Prohibition Officer, or One Stop Centre.',
      'Seek return of Stridhan through criminal complaint or PWDVA Section 19(8) / Section 20.'
    ],
    keywords: ['dowry', 'harassment', 'stridhan', 'gold', 'money demand', 'in-laws', 'section 3', 'section 4', 'section 6']
  },
  {
    id: 'ipc-498a-bns-85',
    title: 'Cruelty by Husband or Relatives — Section 498A IPC / Sections 85–86 BNS, 2023',
    actName: 'Indian Penal Code, 1860 (Sec. 498A) & Bharatiya Nyaya Sanhita, 2023 (Secs. 85–86)',
    sectionRef: 'Section 498A IPC / Sections 85 & 86 BNS',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/20062',
    topics: ['dowry', 'cruelty', 'harassment', 'criminal complaint', 'fir'],
    authoritativeExcerpt:
      'Section 85 BNS (corresponding to Section 498A IPC): Whoever, being the husband or the relative of the husband of a woman, subjects such woman to cruelty shall be punished with imprisonment for a term which may extend to three years and shall also be liable to fine. Section 86 BNS defines "cruelty" as wilful conduct likely to drive the woman to suicide or cause grave injury or danger to life, limb, or health (mental or physical), or harassment with a view to coercing her or any person related to her to meet any unlawful demand for property or valuable security.',
    summary:
      'Makes cruelty by a husband or his relatives punishable with imprisonment up to three years and fine. Cruelty includes wilful conduct likely to drive a woman to suicide or cause grave injury to life, limb, or mental/physical health, as well as harassment to coerce unlawful demands for property or dowry.',
    plainLanguageExplanation:
      'Severe mental or physical cruelty by a husband or his family, especially linked to unlawful demands for money or dowry, is a serious cognizable criminal offence. Under the Bharatiya Nyaya Sanhita (BNS 2023), this provision corresponds to Sections 85 and 86.',
    practicalRemedies: [
      'File a written complaint at the local police station or Mahila Thana to register an FIR.',
      'If police decline to register a cognizable offence FIR, approach the Superintendent of Police under Section 173(4) BNSS (formerly S.154(3) CrPC) or the Magistrate under Section 175(3) BNSS (formerly S.156(3) CrPC).'
    ],
    keywords: ['498a', 'bns 85', 'bns 86', 'cruelty', 'dowry', 'fir', 'harassment', 'husband', 'in-laws', 'torture']
  },
  {
    id: 'maintenance-crpc125-bnss144',
    title: 'Order for Maintenance of Wives, Children and Parents — Section 125 CrPC / Section 144 BNSS, 2023',
    actName: 'Code of Criminal Procedure, 1973 (Sec. 125) & Bharatiya Nagarik Suraksha Sanhita, 2023 (Sec. 144)',
    sectionRef: 'Section 125 CrPC / Section 144 BNSS',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/20099',
    topics: ['maintenance', 'alimony', 'financial support', 'child support'],
    authoritativeExcerpt:
      'Section 144 BNSS (formerly Section 125 CrPC): If any person having sufficient means neglects or refuses to maintain his wife unable to maintain herself, or his legitimate or illegitimate minor child unable to maintain itself, or his father or mother unable to maintain themselves, a Magistrate of the first class may, upon proof of such neglect or refusal, order such person to make a monthly allowance for maintenance, including interim maintenance during pendency.',
    summary:
      'Empowers a Magistrate of the first class (or Family Court) to order a person having sufficient means to pay monthly maintenance to his wife (unable to maintain herself), minor children, or dependent parents if he neglects or refuses to maintain them. Interim maintenance can also be ordered during pendency.',
    plainLanguageExplanation:
      'If your husband refuses to financially support you or your children and you cannot meet your living expenses, you can apply to a Family Court or Magistrate for monthly financial support (maintenance), including temporary support while the case continues.',
    practicalRemedies: [
      'Prepare an Affidavit of Assets and Liabilities as directed by the Supreme Court in Rajnesh v. Neha.',
      'File a maintenance petition at the Family Court or Magistrate Court where you currently reside.',
      'Request interim maintenance so financial support begins before final disposal.'
    ],
    keywords: ['maintenance', 'alimony', 'financial support', 'monthly allowance', 'section 125', 'bnss 144', 'rajnesh v neha']
  },
  {
    id: 'sc-rajnesh-neha-2021',
    title: 'Rajnesh v. Neha (2021) 2 SCC 324 — Maintenance & Disclosure Guidelines',
    actName: 'Supreme Court of India Judgment',
    sectionRef: 'Judicial Guidelines on Maintenance & Disclosure',
    sourceType: 'Official Court Precedent',
    authority: 'Supreme Court of India',
    officialUrl: 'https://main.sci.gov.in/',
    topics: ['maintenance', 'interim maintenance', 'affidavit of disclosure'],
    authoritativeExcerpt:
      'The Supreme Court laid down uniform pan-India guidelines for maintenance claims: (1) both parties must file an Affidavit of Disclosure of Assets and Liabilities; (2) maintenance in all cases is ordinarily awarded from the date of filing the application; and (3) overlapping claims under PWDVA, Section 125 CrPC / Section 144 BNSS, and the Hindu Marriage Act must be disclosed so amounts can be appropriately set off or adjusted.',
    summary:
      'The Supreme Court established uniform pan-India guidelines for maintenance: both parties must file a concise Affidavit of Disclosure of Assets and Liabilities; maintenance is generally payable from the date of filing the application; and overlapping maintenance claims across PWDVA, Section 125 CrPC/144 BNSS, and personal laws must be disclosed and adjusted.',
    plainLanguageExplanation:
      'Courts require both spouses to truthfully declare their income and property, and maintenance is typically calculated from the day you file your application so delays do not deprive you of support.',
    practicalRemedies: [
      'Gather basic proof of household expenses, children’s school fees, medical bills, and any available knowledge of spouse income.',
      'Inform your legal aid lawyer of any other pending maintenance orders.'
    ],
    keywords: ['rajnesh', 'neha', 'maintenance', 'affidavit', 'disclosure', 'date of application', 'alimony']
  },
  {
    id: 'hma-1955-maintenance-stridhan',
    title: 'Hindu Marriage Act, 1955 — Sections 24, 25 & 27 (Interim Maintenance, Permanent Alimony & Property)',
    actName: 'Hindu Marriage Act, 1955',
    sectionRef: 'Sections 24, 25 & 27',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/1560',
    topics: ['maintenance', 'alimony', 'divorce', 'matrimonial property', 'stridhan'],
    authoritativeExcerpt:
      'Section 24 entitles a spouse without sufficient independent income to seek pendente lite (interim) maintenance and litigation expenses during proceedings under the Act. Section 25 authorizes permanent alimony and maintenance on passing any decree. Section 27 empowers the court in matrimonial proceedings to make provisions regarding property presented at or about the time of marriage belonging jointly to both spouses.',
    summary:
      'Provides pendente lite maintenance and litigation expenses (Sec. 24), permanent alimony and maintenance (Sec. 25), and orders regarding joint matrimonial property (Sec. 27) during matrimonial proceedings under the Hindu Marriage Act, 1955.',
    plainLanguageExplanation:
      'During divorce or matrimonial court cases under the Hindu Marriage Act, you can ask the court to order your spouse to pay both your legal case expenses and temporary monthly support, as well as permanent alimony and property settlement orders.',
    practicalRemedies: [
      'File a Section 24 application alongside your main matrimonial petition or response if you lack independent income for legal expenses.',
      'List jointly owned wedding gifts and assets clearly for Section 27 relief.'
    ],
    keywords: ['hindu marriage act', 'section 24', 'section 25', 'alimony', 'divorce', 'litigation expenses', 'maintenance']
  },
  {
    id: 'child-custody-hmga-gwa',
    title: 'Child Custody & Welfare — Guardians and Wards Act, 1890 & Hindu Minority and Guardianship Act, 1956',
    actName: 'Guardians and Wards Act, 1890 & Hindu Minority and Guardianship Act, 1956',
    sectionRef: 'Sections 7 & 17 GWA; Sections 6(a) & 13 HMGA; Section 21 PWDVA',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/2318',
    topics: ['child custody', 'visitation', 'guardianship', 'welfare of child'],
    authoritativeExcerpt:
      'Section 17 GWA & Section 13 HMGA establish that in appointing or declaring a guardian or deciding custody, the welfare of the minor shall be the paramount consideration. Under Section 6(a) of the HMGA, the custody of a minor who has not completed the age of five years shall ordinarily be with the mother. Section 21 of the PWDVA empowers a Magistrate to grant temporary custody orders in domestic violence proceedings.',
    summary:
      'Indian courts decide custody strictly on the "paramount welfare of the child" (Section 17 GWA; Section 13 HMGA). Under Section 6(a) HMGA, the custody of a child under 5 years of age ordinarily remains with the mother. Section 21 PWDVA also allows temporary custody orders in domestic violence cases.',
    plainLanguageExplanation:
      'In child custody disputes, the court focuses primarily on what is safest and best for the child’s health, education, and emotional stability—not who earns more. For children under 5, the law ordinarily favors keeping custody with the mother unless special reasons exist.',
    practicalRemedies: [
      'If facing domestic violence, apply for temporary custody under Section 21 PWDVA alongside protection orders.',
      'For long-term custody or guardianship, file before the Family Court / District Court under the Guardians and Wards Act or applicable personal law.'
    ],
    keywords: ['child custody', 'children', 'guardianship', 'visitation', 'mother custody', 'under 5', 'welfare']
  },
  {
    id: 'crpc-482-bnss-528-quashing',
    title: 'Inherent Powers of High Court (Quashing) — Section 482 CrPC / Section 528 BNSS, 2023 & False Complaint Safeguards',
    actName: 'Code of Criminal Procedure, 1973 (Sec. 482) & Bharatiya Nagarik Suraksha Sanhita, 2023 (Sec. 528)',
    sectionRef: 'Section 482 CrPC / Section 528 BNSS; Section 211 IPC / Section 248 BNS',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/20099',
    topics: ['false criminal complaint', 'quashing', 'section 482', 'anticipatory bail', 'high court'],
    authoritativeExcerpt:
      'Section 528 BNSS (formerly Section 482 CrPC): "Nothing in this Sanhita shall be deemed to limit or affect the inherent powers of the High Court to make such orders as may be necessary to give effect to any order under this Sanhita, or to prevent abuse of the process of any Court or otherwise to secure the ends of justice." Separately, Section 248 BNS (formerly Section 211 IPC) penalizes making a false charge of offence with intent to injure.',
    summary:
      'Section 482 CrPC (now Section 528 BNSS) preserves the inherent power of the High Court to quash criminal proceedings or FIRs to prevent abuse of the process of court or secure the ends of justice. Separately, filing a false criminal charge with intent to injure is punishable under Section 211 IPC / Section 248 BNS.',
    plainLanguageExplanation:
      'If someone files a fabricated or baseless criminal complaint against you, you have legal safeguards: you can seek anticipatory bail, cooperate with the police inquiry by submitting documents/evidence, or ask the High Court to cancel (quash) the case if the complaint shows no real offence or is an abuse of law.',
    practicalRemedies: [
      'Consult a qualified advocate or DLSA lawyer immediately upon receiving a police notice or learning of an FIR.',
      'Never ignore a court summons or police notice (e.g., Section 41A CrPC / Section 35 BNSS notice).',
      'Preserve alibi, chats, timestamps, and documentary records; seek anticipatory bail if arrest is apprehended.'
    ],
    keywords: ['false complaint', 'false case', 'quashing', 'section 482', 'bnss 528', 'bail', 'fir quash', 'arnesh kumar']
  },
  {
    id: 'sc-arnesh-kumar-2014',
    title: 'Arnesh Kumar v. State of Bihar (2014) 8 SCC 273 — Safeguards Against Arbitrary Arrest',
    actName: 'Supreme Court of India Judgment',
    sectionRef: 'Judicial Interpretation of Sections 41 & 41A CrPC / Section 35 BNSS',
    sourceType: 'Official Court Precedent',
    authority: 'Supreme Court of India',
    officialUrl: 'https://main.sci.gov.in/',
    topics: ['false criminal complaint', 'arrest safeguards', '498a', 'notice of appearance'],
    authoritativeExcerpt:
      'The Supreme Court directed that for offences punishable with imprisonment up to 7 years (including Section 498A IPC), police officers shall not automatically arrest the accused without recording written reasons satisfying the statutory checklist under Section 41 CrPC (now Section 35 BNSS) and must ordinarily serve a Notice of Appearance under Section 41A CrPC / Section 35(3) BNSS.',
    summary:
      'The Supreme Court ruled that for offences punishable with imprisonment up to 7 years (including Section 498A IPC), police must not automatically arrest an accused without recording written reasons under Section 41 CrPC (now Section 35 BNSS) and must ordinarily serve a notice of appearance first.',
    plainLanguageExplanation:
      'Police cannot automatically arrest someone in offences carrying up to 7 years punishment without valid written necessity; they are generally required to issue a notice to appear and cooperate with investigation.',
    practicalRemedies: [
      'Respond promptly to a Section 35 BNSS / Section 41A CrPC notice with an advocate.',
      'Apply for anticipatory bail before the Sessions Court or High Court if arrest risk persists.'
    ],
    keywords: ['arnesh kumar', 'arrest', '41a', 'notice', 'false case', 'bail', '498a']
  },
  {
    id: 'bnss-173-zero-fir-women-safeguards',
    title: 'Zero FIR, Electronic FIR & Women Reporting Safeguards — Section 173 BNSS, 2023',
    actName: 'Bharatiya Nagarik Suraksha Sanhita, 2023 (BNSS)',
    sectionRef: 'Sections 173 & 176 BNSS (formerly Secs. 154 & 157 CrPC)',
    sourceType: 'Verified Statutory Provision',
    authority: 'India Code — Ministry of Law and Justice, Government of India',
    officialUrl: 'https://www.indiacode.nic.in/handle/123456789/20099',
    topics: ['fir', 'zero fir', 'police complaint', 'women police officer', 'refusal to register fir'],
    authoritativeExcerpt:
      'Section 173(1) BNSS mandates recording information relating to the commission of a cognizable offence irrespective of the area where the offence is committed (Zero FIR), including via electronic communication (e-FIR, signed within 3 days). For specified offences against women, the statement must be recorded by a woman police officer or woman officer. Under Section 173(4), if police refuse to register an FIR, the informant may send the substance in writing to the Superintendent of Police or apply to the Magistrate under Section 175(3) BNSS.',
    summary:
      'Section 173 BNSS guarantees the right to register a Zero FIR at any police station regardless of jurisdiction, supports e-FIR, requires recording by a woman officer for specified offences against women, and provides escalation to the Superintendent of Police (Sec. 173(4)) or Magistrate (Sec. 175(3)) if police refuse.',
    plainLanguageExplanation:
      'You can report a serious cognizable offence at any police station (Zero FIR), even if it happened in another city. For offences against women, your statement should be recorded by a woman officer, and if a station refuses to file an FIR, you can escalate in writing to the Superintendent of Police or Magistrate.',
    practicalRemedies: [
      'Request a free copy of the registered FIR, which police are legally required to give immediately.',
      'If refused, send your written complaint by registered post to the Superintendent of Police under Sec. 173(4) BNSS.'
    ],
    keywords: ['fir', 'zero fir', 'police station', 'police refused', 'woman police officer', 'bnss 173', 'complaint']
  },
  {
    id: 'nalsa-legal-services-1987',
    title: 'Free Legal Aid for All Women — Section 12(c) Legal Services Authorities Act, 1987',
    actName: 'Legal Services Authorities Act, 1987',
    sectionRef: 'Section 12(c)',
    sourceType: 'Verified Legal Aid Resource',
    authority: 'National Legal Services Authority (NALSA)',
    officialUrl: 'https://nalsa.gov.in/',
    topics: ['free legal aid', 'nalsa', 'dlsa', 'lawyer', 'legal help'],
    authoritativeExcerpt:
      'Section 12(c) of the Legal Services Authorities Act, 1987 states that every person who has to file or defend a case shall be entitled to legal services under this Act if that person is "a woman or a child"—without any income ceiling.',
    summary:
      'Under Section 12(c) of the Legal Services Authorities Act, 1987, every woman—regardless of her income or financial status—is legally entitled to free legal services, including representation by an advocate, court fee exemptions, and drafting assistance through NALSA, SLSA, and DLSA.',
    plainLanguageExplanation:
      'In India, every woman has an unconditional legal right to a free lawyer and free court representation through the Government Legal Services Authority (NALSA/DLSA), no matter what her income is.',
    practicalRemedies: [
      'Call NALSA Toll-Free Helpline 15100 or apply online at nalsa.gov.in.',
      'Visit the District Legal Services Authority (DLSA) desk located inside your local District Court complex with basic identity details.'
    ],
    keywords: ['free legal aid', 'free lawyer', 'nalsa', 'dlsa', '15100', 'women legal help', 'cost', 'cannot afford']
  }
];

export const LEGAL_AID_RESOURCES: LegalAidResource[] = [
  {
    id: 'helpline-112',
    name: 'Emergency Response Support System (ERSS)',
    category: 'Emergency Helpline',
    state: 'All India',
    district: 'All Districts',
    helpline: '112',
    website: 'https://112.gov.in/',
    services: ['Immediate police dispatch', 'Emergency physical danger response', 'Ambulance & fire dispatch'],
    availability: '24x7 Toll-Free',
    verifiedSource: 'Ministry of Home Affairs, Government of India'
  },
  {
    id: 'helpline-181',
    name: 'Women Helpline (Universal)',
    category: 'Emergency Helpline',
    state: 'All India',
    district: 'All Districts',
    helpline: '181',
    website: 'https://wcd.nic.in/',
    services: ['Crisis intervention for women', 'Referral to One Stop Centres (Sakhi)', 'Police and shelter coordination'],
    availability: '24x7 Toll-Free',
    verifiedSource: 'Ministry of Women & Child Development, Govt. of India'
  },
  {
    id: 'helpline-ncw',
    name: 'National Commission for Women (NCW) 24x7 Helpline',
    category: 'National Authority',
    state: 'All India',
    district: 'All Districts',
    helpline: '7827170170',
    website: 'https://www.ncw.nic.in/',
    services: ['Domestic violence complaint registration', 'Dowry harassment support', 'Police & counseling coordination'],
    availability: '24x7 Helpline',
    verifiedSource: 'National Commission for Women'
  },
  {
    id: 'nalsa-15100',
    name: 'National Legal Services Authority (NALSA)',
    category: 'National Authority',
    state: 'All India',
    district: 'All Districts',
    helpline: '15100',
    website: 'https://nalsa.gov.in/',
    services: ['Free legal aid for all women under Sec. 12(c) LSA Act', 'Panel advocate assignment', 'Lok Adalat & mediation'],
    availability: 'Toll-Free Legal Aid Helpline',
    verifiedSource: 'National Legal Services Authority (nalsa.gov.in)'
  },
  {
    id: 'cyber-1930',
    name: 'National Cyber Crime Helpline',
    category: 'Emergency Helpline',
    state: 'All India',
    district: 'All Districts',
    helpline: '1930',
    website: 'https://cybercrime.gov.in/',
    services: ['Online harassment & non-consensual imagery reporting', 'Cyber stalking & financial fraud reporting'],
    availability: '24x7 Toll-Free',
    verifiedSource: 'Ministry of Home Affairs (cybercrime.gov.in)'
  },
  {
    id: 'kslsa-karnataka',
    name: 'Karnataka State Legal Services Authority (KSLSA)',
    category: 'State Legal Services',
    state: 'Karnataka',
    district: 'Bengaluru Urban & All Karnataka Districts',
    helpline: '15100 / 1800-425-90900',
    website: 'https://kslsa.kar.nic.in/',
    services: ['Free legal representation in Karnataka courts', 'DLSA referral', 'Family & matrimonial Lok Adalat'],
    availability: 'Official Working Hours & 15100 Helpline',
    verifiedSource: 'Karnataka State Legal Services Authority'
  },
  {
    id: 'dlsa-bengaluru',
    name: 'District Legal Services Authority, Bengaluru Urban',
    category: 'District Legal Services',
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    helpline: '15100',
    website: 'https://bengaluru.dcourts.gov.in/',
    services: ['City Civil Court Legal Aid Clinic', 'Free PWDVA & Sec. 125 CrPC/144 BNSS petition drafting', 'Mediation Centre'],
    availability: 'Court Working Days (10:00 AM – 5:30 PM)',
    verifiedSource: 'eCourts District Portal / KSLSA'
  },
  {
    id: 'dlsa-mysuru',
    name: 'District Legal Services Authority, Mysuru',
    category: 'District Legal Services',
    state: 'Karnataka',
    district: 'Mysuru',
    helpline: '15100',
    website: 'https://mysuru.dcourts.gov.in/',
    services: ['ADR Centre Mysuru', 'Free family & women’s legal representation', 'Sakhi One Stop referral'],
    availability: 'Court Working Days',
    verifiedSource: 'eCourts District Portal / KSLSA'
  },
  {
    id: 'tslsa-telangana',
    name: 'Telangana State Legal Services Authority (TSLSA)',
    category: 'State Legal Services',
    state: 'Telangana',
    district: 'Hyderabad & All Telangana Districts',
    helpline: '15100',
    website: 'https://tslsa.telangana.gov.in/',
    services: ['Free legal aid under Sec. 12(c)', 'Bharosa & Sakhi center legal coordination', 'Family court mediation'],
    availability: 'Official Working Hours & 15100 Helpline',
    verifiedSource: 'Telangana State Legal Services Authority'
  },
  {
    id: 'dlsa-hyderabad',
    name: 'District Legal Services Authority, Hyderabad & Ranga Reddy',
    category: 'District Legal Services',
    state: 'Telangana',
    district: 'Hyderabad',
    helpline: '15100',
    website: 'https://hyderabad.dcourts.gov.in/',
    services: ['City Civil Court Nyaya Seva Sadan', 'Free advocate assignment', 'Domestic violence legal assistance'],
    availability: 'Court Working Days',
    verifiedSource: 'eCourts District Portal / TSLSA'
  },
  {
    id: 'apslsa-andhra',
    name: 'Andhra Pradesh State Legal Services Authority (APSLSA)',
    category: 'State Legal Services',
    state: 'Andhra Pradesh',
    district: 'All Andhra Pradesh Districts',
    helpline: '15100',
    website: 'https://apslsa.ap.nic.in/',
    services: ['Free legal representation for women', 'Disha / Sakhi One Stop Centre linkage', 'District mediation'],
    availability: 'Official Working Hours & 15100 Helpline',
    verifiedSource: 'AP State Legal Services Authority'
  },
  {
    id: 'dslsa-delhi',
    name: 'Delhi State Legal Services Authority (DSLSA)',
    category: 'State Legal Services',
    state: 'Delhi',
    district: 'All Delhi Districts',
    helpline: '1516 / 15100',
    website: 'https://dslsa.org/',
    services: ['24x7 Legal Aid Helpline 1516', 'Mahila Courts legal aid', 'One Stop Centre legal counseling'],
    availability: '24x7 Helpline (1516)',
    verifiedSource: 'Delhi State Legal Services Authority'
  },
  {
    id: 'mslsa-maharashtra',
    name: 'Maharashtra State Legal Services Authority (MSLSA)',
    category: 'State Legal Services',
    state: 'Maharashtra',
    district: 'Mumbai, Pune & All Maharashtra Districts',
    helpline: '15100',
    website: 'https://legalservices.maharashtra.gov.in/',
    services: ['Free legal representation for women', 'Family Court Legal Aid Clinic', 'Protection Officer coordination'],
    availability: 'Official Working Hours & 15100 Helpline',
    verifiedSource: 'Maharashtra State Legal Services Authority'
  },
  {
    id: 'tnslsa-tamilnadu',
    name: 'Tamil Nadu State Legal Services Authority (TNSLSA)',
    category: 'State Legal Services',
    state: 'Tamil Nadu',
    district: 'Chennai & All Tamil Nadu Districts',
    helpline: '15100',
    website: 'https://www.tnlegalservices.tn.gov.in/',
    services: ['Free legal aid & representation', 'All Women Police Station coordination', 'Lok Adalat settlement'],
    availability: 'Official Working Hours & 15100 Helpline',
    verifiedSource: 'Tamil Nadu State Legal Services Authority'
  }
];
