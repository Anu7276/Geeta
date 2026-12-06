export type ConversationPhase = "clarify" | "guide";

export interface PhaseMessage {
  role: "user" | "assistant";
  content: string;
}

const DIRECT_ADVICE_PATTERNS = [
  /\bwhat should i do\b/i,
  /\bwhat do i do\b/i,
  /\btell me what to do\b/i,
  /\bgive me advice\b/i,
  /\bgive me steps\b/i,
  /\bhow do i fix\b/i,
  /\bhow can i stop\b/i,
  /\bkya karu\b/i,
  /\bkya karun\b/i,
  /\bkya karna chahiye\b/i,
  /क्या करूँ/,
  /क्या करूं/,
  /क्या करना चाहिए/,
  /उपाय बता/,
  /सलाह दो/,
];

const EXPLICIT_CRISIS_PATTERNS = [
  /\bsuicide\b/i,
  /\bself[- ]?harm\b/i,
  /\bkill myself\b/i,
  /\b(end|ending) my life\b/i,
  /\bwant to die\b/i,
  /\bhurt(?:ing)? myself\b/i,
  /\bwant to end it\b/i,
  /\bwant to disappear\b/i,
  /\bno point\b/i,
  /\bno reason to live\b/i,
  /\bbetter off without me\b/i,
  /\bmere bina sab theek\b/i,
  /\bsab khatam\b/i,
  /\bkhatam kar(?:\s+du)?\b/i,
  /\bkoi farak nahi padega\b/i,
  /\bjeene ka koi matlab nahi\b/i,
  /\bcan'?t go on\b/i,
  /\bdon'?t want to live\b/i,
  /\babuse\b/i,
  /\bin danger\b/i,
  /आत्महत्या/,
  /मरना चाहता/,
  /मरना चाहती/,
  /जान दे/,
  /जीना नहीं/,
  /कोई फायदा नहीं/,
  /सब खत्म/,
  /मेरे बिना सब ठीक/,
  /कोई फर्क नहीं पड़ेगा/,
  /जीने का कोई मतलब नहीं/,
  /\bmarna chaht[ai]\b/i,
  /\bjeena nahi\b/i,
  /\bjeene ka man+ nahi\b/i,
  /\bjaan de\b/i,
  /\bkoi fayda nahi\b/i,
  /\bab aur nahi hota.*jeena\b/i,
  /\bjeena bekar\b/i,
  /\bsabko meri zarurat nahi\b/i,
  /\bmeri zarurat nahi\b/i,
  /\bbojh ban gay[ai]\b/i,
  /अब और नहीं होता मुझसे जीना/,
  /जीना बेकार लगता/,
  /सबको मेरी ज़रूरत नहीं/,
  /सबको मेरी जरूरत नहीं/,
  /मैं बोझ बन गया/,
  /मैं बोझ बन गई/,
];

const AMBIGUOUS_CRISIS_PATTERNS = [
  /\bhopeless\b/i,
  /\bworthless\b/i,
  /\btired of everything\b/i,
  /\bfeel(?:ing)? alone\b/i,
  /\ball alone\b/i,
  /\bcan'?t take this anymore\b/i,
  /\bcan'?t do this anymore\b/i,
  /\bwant to give up\b/i,
  /\bgive up on life\b/i,
  /\btired of living\b/i,
  /\bno point in living\b/i,
  /\bno way out\b/i,
  /\bab aur nahi hota\b/i,
  /\bzindagi se thak\b/i,
  /\bthak gaya jeene\b/i,
  /\bthak gayi jeene\b/i,
  /निराश/,
  /थक गया/,
  /थक गई/,
  /अकेला/,
  /अकेली/,
  /बेकार/,
  /जीने का मन नहीं/,
  /हार मान/,
];

const DETAIL_MARKERS = [
  /\bsince\b/i,
  /\bfor \d+/i,
  /\b(days|weeks|months|years)\b/i,
  /\bi feel\b/i,
  /\bi want\b/i,
  /\bbecause\b/i,
  /\bmere\b/i,
  /\bmahine\b/i,
  /\bsaal\b/i,
  /\bhafte\b/i,
  /महीने/,
  /साल/,
  /हफ्ते/,
  /चाहता/,
  /चाहती/,
  /लगता/,
];

export function isCrisisMessage(text: string): boolean {
  return EXPLICIT_CRISIS_PATTERNS.some((re) => re.test(text));
}

export function needsSafetyModelCheck(text: string): boolean {
  return AMBIGUOUS_CRISIS_PATTERNS.some((re) => re.test(text));
}

export function hasPriorGuideReply(messages: PhaseMessage[]): boolean {
  const prior = messages.slice(0, -1);
  let sawClarifyQuestion = false;
  let sawUserAfterClarify = false;

  for (const msg of prior) {
    if (msg.role === "assistant") {
      const words = msg.content.trim().split(/\s+/).filter(Boolean).length;
      const hasSteps = /^\s*1\./m.test(msg.content);
      const hasNoQuestion = !msg.content.includes("?");
      if (hasSteps || words >= 85 || sawUserAfterClarify || hasNoQuestion) {
        return true;
      }
      if (msg.content.includes("?")) {
        sawClarifyQuestion = true;
      }
    } else if (msg.role === "user" && sawClarifyQuestion) {
      sawUserAfterClarify = true;
    }
  }

  return false;
}

export function determinePhase(messages: PhaseMessage[]): {
  phase: ConversationPhase;
  isCrisis: boolean;
  isFollowUp: boolean;
  reason: string;
} {
  const userMessages = messages.filter((m) => m.role === "user");
  const lastUserText = userMessages[userMessages.length - 1]?.content ?? "";
  const wordCount = lastUserText.trim().split(/\s+/).filter(Boolean).length;

  if (isCrisisMessage(lastUserText)) {
    return {
      phase: "guide",
      isCrisis: true,
      isFollowUp: false,
      reason: "crisis_safety",
    };
  }

  if (hasPriorGuideReply(messages) && wordCount <= 12) {
    return {
      phase: "guide",
      isCrisis: false,
      isFollowUp: true,
      reason: "short_guide_followup",
    };
  }

  if (DIRECT_ADVICE_PATTERNS.some((re) => re.test(lastUserText))) {
    return {
      phase: "guide",
      isCrisis: false,
      isFollowUp: false,
      reason: "direct_advice_request",
    };
  }

  // First message with substantial details (duration, feelings, and wants)
  if (userMessages.length === 1) {
    const detailHits = DETAIL_MARKERS.filter((re) => re.test(lastUserText)).length;
    if (wordCount >= 18 && detailHits >= 2) {
      return {
        phase: "guide",
        isCrisis: false,
        isFollowUp: false,
        reason: "detailed_first_message",
      };
    }
    return {
      phase: "clarify",
      isCrisis: false,
      isFollowUp: false,
      reason: "single_user_message",
    };
  }

  // Check if Krishna asked a question earlier and the user has replied after it
  let askedQuestion = false;
  let answeredAfterQuestion = false;
  for (const msg of messages) {
    if (msg.role === "assistant" && msg.content.includes("?")) {
      askedQuestion = true;
    } else if (msg.role === "user" && askedQuestion) {
      answeredAfterQuestion = true;
    }
  }

  if (!answeredAfterQuestion) {
    return {
      phase: "clarify",
      isCrisis: false,
      isFollowUp: false,
      reason: "user_has_not_answered_question",
    };
  }

  return {
    phase: "guide",
    isCrisis: false,
    isFollowUp: false,
    reason: "clarified_ready_for_guide",
  };
}
