import { useEffect, useState, type RefObject } from "react";

export type AppLanguage = "en" | "kn" | "hi";

const LANGUAGE_STORAGE_KEY = "mdms-language";

const DICTIONARY: Record<Exclude<AppLanguage, "en">, Record<string, string>> = {
  kn: {
    // Layout & Navigation
    "Meter data management": "ಮೀಟರ್ ಡೇಟಾ ನಿರ್ವಹಣೆ",
    "WORKSPACE": "ಕಾರ್ಯಕ್ಷೇತ್ರ",
    "Workspace": "ಕಾರ್ಯಕ್ಷೇತ್ರ",
    "Systems operational": "ವ್ಯವಸ್ಥೆಗಳು ಸಕ್ರಿಯವಾಗಿವೆ",
    "Synced just now": "ಈಗಲೇ ಸಿಂಕ್ ಆಗಿದೆ",
    "System online": "ವ್ಯವಸ್ಥೆ ಆನ್‌ಲೈನ್‌ನಲ್ಲಿದೆ",
    "Collapse sidebar": "ಸೈಡ್‌ಬಾರ್ ಕುಗ್ಗಿಸಿ",
    "Expand sidebar": "ಸೈಡ್‌ಬಾರ್ ವಿಸ್ತರಿಸಿ",
    "Notifications": "ಅಧಿಸೂಚನೆಗಳು",
    "unread": "ಓದದಿರುವವು",
    "Mark all as read": "ಎಲ್ಲವನ್ನೂ ಓದಿದಂತೆ ಗುರುತಿಸಿ",
    "Saving...": "ಉಳಿಸಲಾಗುತ್ತಿದೆ...",
    "No notifications yet.": "ಇನ್ನೂ ಯಾವುದೇ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.",
    "View all notifications": "ಎಲ್ಲಾ ಅಧಿಸೂಚನೆಗಳನ್ನು ನೋಡಿ",
    "Settings": "ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "Log out": "ಲಾಗ್ ಔಟ್",
    "Dashboard": "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "Zones": "ವಲಯಗಳು",
    "Meters": "ಮೀಟರ್‌ಗಳು",
    "Meter Management": "ಮೀಟರ್ ನಿರ್ವಹಣೆ",
    "User Management": "ಬಳಕೆದಾರರ ನಿರ್ವಹಣೆ",
    "Reports & Analytics": "ವರದಿಗಳು ಮತ್ತು ವಿಶ್ಲೇಷಣೆ",
    "Users & roles": "ಬಳಕೆದಾರರು ಮತ್ತು ಪಾತ್ರಗಳು",
    "Audit logs": "ಆಡಿಟ್ ಲಾಗ್‌ಗಳು",
    "Audit Logs": "ಆಡಿಟ್ ಲಾಗ್‌ಗಳು",
    "Bills & payments": "ಬಿಲ್‌ಗಳು ಮತ್ತು ಪಾವತಿಗಳು",
    "Meter readings": "ಮೀಟರ್ ರೀಡಿಂಗ್‌ಗಳು",
    "Alerts": "ಎಚ್ಚರಿಕೆಗಳು",
    "Reports": "ವರದಿಗಳು",
    "Profile": "ಪ್ರೊಫೈಲ್",
    "Consumer": "ಗ್ರಾಹಕರು",
    "Zone administrator": "ವಲಯ ನಿರ್ವಾಹಕ",
    "Enterprise administrator": "ಎಂಟರ್‌ಪ್ರೈಸ್ ನಿರ್ವಾಹಕ",
    "All zones": "ಎಲ್ಲಾ ವಲಯಗಳು",
    "My account": "ನನ್ನ ಖಾತೆ",

    // Zone & Common Dashboard Pages
    "Zone Dashboard": "ವಲಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "Monitor meter performance, customer activity and electricity consumption.":
      "ಮೀಟರ್ ಕಾರ್ಯಕ್ಷಮತೆ, ಗ್ರಾಹಕರ ಚಟುವಟಿಕೆ ಮತ್ತು ವಿದ್ಯುತ್ ಬಳಕೆಯನ್ನು ಮೇಲ್ವಿಚಾರಣೆ ಮಾಡಿ.",
    "Zone overview": "ವಲಯ ಅವಲೋಕನ",
    "Your assigned service area": "ನಿಮ್ಮ ನಿಯೋಜಿತ ಸೇವಾ ಪ್ರದೇಶ",
    "Active meters": "ಸಕ್ರಿಯ ಮೀಟರ್‌ಗಳು",
    "Average usage": "ಸರಾಸರಿ ಬಳಕೆ",
    "Pending alerts": "ಬಾಕಿ ಇರುವ ಎಚ್ಚರಿಕೆಗಳು",
    "connectivity": "ಸಂಪರ್ಕ",
    "vs. last month": "ಕಳೆದ ತಿಂಗಳಿಗೆ ಹೋಲಿಸಿದರೆ",
    "Zone consumption": "ವಲಯದ ವಿದ್ಯುತ್ ಬಳಕೆ",
    "Electricity usage across your assigned zone": "ನಿಮ್ಮ ನಿಯೋಜಿತ ವಲಯದಲ್ಲಿನ ವಿದ್ಯುತ್ ಬಳಕೆ",
    "Current period": "ಪ್ರಸ್ತುತ ಅವಧಿ",
    "Previous period": "ಹಿಂದಿನ ಅವಧಿ",
    "Day": "ದಿನ",
    "Week": "ವಾರ",
    "Month": "ತಿಂಗಳು",
    "Year": "ವರ್ಷ",
    "Total customers": "ಒಟ್ಟು ಗ್ರಾಹಕರು",
    "Meter connectivity": "ಮೀಟರ್ ಸಂಪರ್ಕ",
    "Zone status": "ವಲಯ ಸ್ಥಿತಿ",
    "Normal": "ಸಾಮಾನ್ಯ",
    "Readings are up to date": "ರೀಡಿಂಗ್‌ಗಳು ನವೀಕೃತವಾಗಿವೆ",
    "Quick actions": "ತ್ವರಿತ ಕ್ರಿಯೆಗಳು",
    "Keep your zone running smoothly.": "ನಿಮ್ಮ ವಲಯವನ್ನು ಸುಗಮವಾಗಿ ನಡೆಸುತ್ತಿರಿ.",
    "Generate report": "ವರದಿ ರಚಿಸಿ",
    "Add meter": "ಮೀಟರ್ ಸೇರಿಸಿ",
    "Recent alerts": "ಇತ್ತೀಚಿನ ಎಚ್ಚರಿಕೆಗಳು",
    "View all alerts": "ಎಲ್ಲಾ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನೋಡಿ",
    "Smart meters": "ಸ್ಮಾರ್ಟ್ ಮೀಟರ್‌ಗಳು",
    "Customers": "ಗ್ರಾಹಕರು",
    "Add customer": "ಗ್ರಾಹಕರನ್ನು ಸೇರಿಸಿ",
    "Import CSV": "CSV ಆಮದು ಮಾಡಿ",
    "Export CSV": "CSV ರಫ್ತು ಮಾಡಿ",
    "Export PDF": "PDF ರಫ್ತು ಮಾಡಿ",
    "Zone Settings": "ವಲಯ ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
    "Alerts & Notifications": "ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಅಧಿಸೂಚನೆಗಳು",

    // Enterprise & End-User Pages
    "Enterprise Dashboard": "ಎಂಟರ್‌ಪ್ರೈಸ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    "Consumption Intelligence": "ಬಳಕೆ ವಿಶ್ಲೇಷಣೆ",
    "Zone Management": "ವಲಯ ನಿರ್ವಹಣೆ",
    "Add Zone": "ವಲಯ ಸೇರಿಸಿ",
    "Total Zones": "ಒಟ್ಟು ವಲಯಗಳು",
    "Active Zones": "ಸಕ್ರಿಯ ವಲಯಗಳು",
    "Total Meters": "ಒಟ್ಟು ಮೀಟರ್‌ಗಳು",
    "Total Users": "ಒಟ್ಟು ಬಳಕೆದಾರರು",
    "Active Users": "ಸಕ್ರಿಯ ಬಳಕೆದಾರರು",
    "Inactive Users": "ನಿಷ್ಕ್ರಿಯ ಬಳಕೆದಾರರು",
    "Activity History": "ಚಟುವಟಿಕೆ ಇತಿಹಾಸ",
    "Active": "ಸಕ್ರಿಯ",
    "Inactive": "ನಿಷ್ಕ್ರಿಯ",
    "Status": "ಸ್ಥಿತಿ",
    "Actions": "ಕ್ರಿಯೆಗಳು",
    "Edit": "ತಿದ್ದುಪಡಿ",
    "Save": "ಉಳಿಸಿ",
    "Cancel": "ರದ್ದುಮಾಡಿ",
  },
  hi: {
    // Layout & Navigation
    "Meter data management": "मीटर डेटा प्रबंधन",
    "WORKSPACE": "कार्यक्षेत्र",
    "Workspace": "कार्यक्षेत्र",
    "Systems operational": "सिस्टम चालू हैं",
    "Synced just now": "अभी सिंक हुआ",
    "System online": "सिस्टम ऑनलाइन है",
    "Collapse sidebar": "साइडबार छोटा करें",
    "Expand sidebar": "साइडबार बड़ा करें",
    "Notifications": "सूचनाएं",
    "unread": "अपठित",
    "Mark all as read": "सभी को पढ़ा हुआ चिह्नित करें",
    "Saving...": "सहेजा जा रहा है...",
    "No notifications yet.": "अभी कोई सूचना नहीं है।",
    "View all notifications": "सभी सूचनाएं देखें",
    "Settings": "सेटिंग्स",
    "Log out": "लॉग आउट",
    "Dashboard": "डैशबोर्ड",
    "Zones": "ज़ोन",
    "Meters": "मीटर",
    "Meter Management": "मीटर प्रबंधन",
    "User Management": "उपयोगकर्ता प्रबंधन",
    "Reports & Analytics": "रिपोर्ट और विश्लेषण",
    "Users & roles": "उपयोगकर्ता और भूमिकाएं",
    "Audit logs": "ऑडिट लॉग",
    "Audit Logs": "ऑडिट लॉग",
    "Bills & payments": "बिल और भुगतान",
    "Meter readings": "मीटर रीडिंग",
    "Alerts": "अलर्ट",
    "Reports": "रिपोर्ट",
    "Profile": "प्रोफ़ाइल",
    "Consumer": "उपभोक्ता",
    "Zone administrator": "ज़ोन प्रशासक",
    "Enterprise administrator": "एंटरप्राइज़ प्रशासक",
    "All zones": "सभी ज़ोन",
    "My account": "मेरा खाता",

    // Zone & Common Dashboard Pages
    "Zone Dashboard": "ज़ोन डैशबोर्ड",
    "Monitor meter performance, customer activity and electricity consumption.":
      "मीटर प्रदर्शन, ग्राहक गतिविधि और बिजली की खपत की निगरानी करें।",
    "Zone overview": "ज़ोन अवलोकन",
    "Your assigned service area": "आपका आवंटित सेवा क्षेत्र",
    "Active meters": "सक्रिय मीटर",
    "Average usage": "औसत उपयोग",
    "Pending alerts": "लंबित अलर्ट",
    "connectivity": "कनेक्टिविटी",
    "vs. last month": "पिछले महीने की तुलना में",
    "Zone consumption": "ज़ोन की खपत",
    "Electricity usage across your assigned zone": "आपके आवंटित ज़ोन में बिजली की खपत",
    "Current period": "वर्तमान अवधि",
    "Previous period": "पिछली अवधि",
    "Day": "दिन",
    "Week": "सप्ताह",
    "Month": "महीना",
    "Year": "वर्ष",
    "Total customers": "कुल ग्राहक",
    "Meter connectivity": "मीटर कनेक्टिविटी",
    "Zone status": "ज़ोन स्थिति",
    "Normal": "सामान्य",
    "Readings are up to date": "रीडिंग अद्यतन हैं",
    "Quick actions": "त्वरित कार्रवाइयाँ",
    "Keep your zone running smoothly.": "अपने ज़ोन को सुचारू रूप से चलाते रहें।",
    "Generate report": "रिपोर्ट बनाएं",
    "Add meter": "मीटर जोड़ें",
    "Recent alerts": "हाल के अलर्ट",
    "View all alerts": "सभी अलर्ट देखें",
    "Smart meters": "स्मार्ट मीटर",
    "Customers": "ग्राहक",
    "Add customer": "ग्राहक जोड़ें",
    "Import CSV": "CSV आयात करें",
    "Export CSV": "CSV निर्यात करें",
    "Export PDF": "PDF निर्यात करें",
    "Zone Settings": "ज़ोन सेटिंग्स",
    "Alerts & Notifications": "अलर्ट और सूचनाएं",

    // Enterprise & End-User Pages
    "Enterprise Dashboard": "एंटरप्राइज़ डैशबोर्ड",
    "Consumption Intelligence": "खपत विश्लेषण",
    "Zone Management": "ज़ोन प्रबंधन",
    "Add Zone": "ज़ोन जोड़ें",
    "Total Zones": "कुल ज़ोन",
    "Active Zones": "सक्रिय ज़ोन",
    "Total Meters": "कुल मीटर",
    "Total Users": "कुल उपयोगकर्ता",
    "Active Users": "सक्रिय उपयोगकर्ता",
    "Inactive Users": "निष्क्रिय उपयोगकर्ता",
    "Activity History": "गतिविधि इतिहास",
    "Active": "सक्रिय",
    "Inactive": "निष्क्रिय",
    "Status": "स्थिति",
    "Actions": "कार्रवाइयाँ",
    "Edit": "संपादित करें",
    "Save": "सहेजें",
    "Cancel": "रद्द करें",
  },
};

export function translateText(language: AppLanguage, text: string): string {
  if (language === "en") return text;
  return DICTIONARY[language][text] ?? text;
}

export function useAppLanguage() {
  const [language, setLanguage] = useState<AppLanguage>(() => {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return stored === "kn" || stored === "hi" ? stored : "en";
  });

  useEffect(() => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    document.documentElement.lang = language;
  }, [language]);

  return {
    language,
    setLanguage,
    t: (text: string) => translateText(language, text),
  };
}

const originalTextMap = new WeakMap<Text, string>();

export function useTranslateDom(
  containerRef: RefObject<HTMLElement | null>,
  language: AppLanguage,
) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    let applying = false;

    const applyTranslations = () => {
      if (applying) return;
      applying = true;
      try {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const textNode = node as Text;
          const parentTag = textNode.parentElement?.tagName;
          if (parentTag !== "SCRIPT" && parentTag !== "STYLE") {
            const current = textNode.nodeValue ?? "";
            const original = originalTextMap.get(textNode) ?? current;
            const trimmed = original.trim();
            if (trimmed) {
              const isKnown =
                trimmed in DICTIONARY.kn || trimmed in DICTIONARY.hi;
              if (isKnown) {
                originalTextMap.set(textNode, original);
                const translated = translateText(language, trimmed);
                const leading = original.slice(0, original.indexOf(trimmed));
                const trailing = original.slice(
                  original.indexOf(trimmed) + trimmed.length,
                );
                const nextValue = `${leading}${translated}${trailing}`;
                if (current !== nextValue) {
                  textNode.nodeValue = nextValue;
                }
              }
            }
          }
          node = walker.nextNode();
        }
      } finally {
        applying = false;
      }
    };

    applyTranslations();

    const observer = new MutationObserver(() => {
      applyTranslations();
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });

    return () => {
      observer.disconnect();
    };
  }, [containerRef, language]);
}
