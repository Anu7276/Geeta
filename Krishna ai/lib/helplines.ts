// Official Tele-MANAS (Ministry of Health and Family Welfare, Government of India)
// Source: https://telemanas.mohfw.gov.in/
export const INDIA_HELPLINE = {
  name: "Tele-MANAS",
  shortCode: "14416",
  tollFree: "1-800-891-4416",
  availability: "24/7, free and confidential",
  sourceUrl: "https://telemanas.mohfw.gov.in/",
};

export function getCrisisHelplineText(language: "en" | "hi"): string {
  if (language === "hi") {
    return `भारत में तुम अभी Tele-MANAS हेल्पलाइन ${INDIA_HELPLINE.shortCode} या ${INDIA_HELPLINE.tollFree} (24/7, निःशुल्क) पर कॉल कर सकते हो, या अगर किसी अन्य देश में हो तो अपने नज़दीकी इमरजेंसी नंबर पर तुरंत संपर्क करो।`;
  }

  return `In India, you can call ${INDIA_HELPLINE.name} right now at ${INDIA_HELPLINE.shortCode} or ${INDIA_HELPLINE.tollFree} (${INDIA_HELPLINE.availability}), or reach your local emergency number if you are outside India.`;
}

export function getFixedCrisisReply(language: "en" | "hi"): string {
  if (language === "hi") {
    return `मित्र, तुम्हारी ज़िन्दगी बहुत कीमती है और तुम अकेले नहीं हो। कृपया अभी किसी भरोसेमंद दोस्त, परिवार के सदस्य या पास के किसी व्यक्ति से बात करो। ${getCrisisHelplineText("hi")}`;
  }
  return `Your life truly matters, and you are not alone. Please reach out right now to a trusted friend, family member, or someone nearby who can be with you. ${getCrisisHelplineText("en")}`;
}
