import { useEffect, useState, type RefObject } from "react";
import { canTranslateText, getCachedTranslation, translateBatch } from "./translationService";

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

const SUPPLEMENTAL_DICTIONARY: Record<Exclude<AppLanguage, "en">, Record<string, string>> = {
  kn: {
    "Payment History": "ಪಾವತಿ ಇತಿಹಾಸ",
    "Bills & payments": "ಬಿಲ್‌ಗಳು ಮತ್ತು ಪಾವತಿಗಳು",
    "View your previous electricity bill payments.": "ನಿಮ್ಮ ಹಿಂದಿನ ವಿದ್ಯುತ್ ಬಿಲ್ ಪಾವತಿಗಳನ್ನು ವೀಕ್ಷಿಸಿ.",
    "Meter Data": "ಮೀಟರ್ ಡೇಟಾ",
    "Monitor your electricity consumption across Day, Week, Month, and Year views.": "ದಿನ, ವಾರ, ತಿಂಗಳು ಮತ್ತು ವರ್ಷದ ವೀಕ್ಷಣೆಗಳಲ್ಲಿ ನಿಮ್ಮ ವಿದ್ಯುತ್ ಬಳಕೆಯನ್ನು ಗಮನಿಸಿ.",
    "Chart Reference Date": "ಚಾರ್ಟ್ ಉಲ್ಲೇಖ ದಿನಾಂಕ",
    "Table Start Date": "ಪಟ್ಟಿ ಪ್ರಾರಂಭ ದಿನಾಂಕ",
    "Table End Date": "ಪಟ್ಟಿ ಅಂತಿಮ ದಿನಾಂಕ",
    "All Meters": "ಎಲ್ಲಾ ಮೀಟರ್‌ಗಳು",
    "Total Consumption": "ಒಟ್ಟು ಬಳಕೆ",
    "Successful payments": "ಯಶಸ್ವಿ ಪಾವತಿಗಳು",
    "Most recent activity": "ಇತ್ತೀಚಿನ ಚಟುವಟಿಕೆ",
    "Transactions": "ವಹಿವಾಟುಗಳು",
    "Your recent bill payment activity": "ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಬಿಲ್ ಪಾವತಿ ಚಟುವಟಿಕೆ",
    "Transaction": "ವಹಿವಾಟು",
    "Bill": "ಬಿಲ್",
    "Date": "ದಿನಾಂಕ",
    "Method": "ವಿಧಾನ",
    "Amount": "ಮೊತ್ತ",
    "Receipt": "ರಸೀದಿ",
    "Download": "ಡೌನ್‌ಲೋಡ್",
    "Unavailable": "ಲಭ್ಯವಿಲ್ಲ",
    "No payments yet": "ಇನ್ನೂ ಯಾವುದೇ ಪಾವತಿಗಳಿಲ್ಲ",
    "Your completed and attempted payments will appear here.": "ನೀವು ಪೂರ್ಣಗೊಳಿಸಿದ ಮತ್ತು ಪ್ರಯತ್ನಿಸಿದ ಪಾವತಿಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.",
    "Zone Admin": "ವಲಯ ನಿರ್ವಾಹಕರು",
    "Location": "ಸ್ಥಳ",
    "Pincode": "ಅಂಚೆ ಕೋಡ್",
    "All Zones": "ಎಲ್ಲಾ ವಲಯಗಳು",
    "All Statuses": "ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು",
    "All statuses": "ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು",
    "All Severities": "ಎಲ್ಲಾ ತೀವ್ರತೆಗಳು",
    "All severities": "ಎಲ್ಲಾ ತೀವ್ರತೆಗಳು",
    "All actions": "ಎಲ್ಲಾ ಕ್ರಿಯೆಗಳು",
    "All results": "ಎಲ್ಲಾ ಫಲಿತಾಂಶಗಳು",
    "All rules": "ಎಲ್ಲಾ ನಿಯಮಗಳು",
    "Critical": "ಗಂಭೀರ",
    "High": "ಹೆಚ್ಚು",
    "Medium": "ಮಧ್ಯಮ",
    "Low": "ಕಡಿಮೆ",
    "Open": "ತೆರೆದಿದೆ",
    "Acknowledged": "ಸ್ವೀಕರಿಸಲಾಗಿದೆ",
    "Resolved": "ಪರಿಹರಿಸಲಾಗಿದೆ",
    "Failed": "ವಿಫಲವಾಗಿದೆ",
    "Success": "ಯಶಸ್ವಿ",
    "Failure": "ವಿಫಲತೆ",
    "Unresolved": "ಪರಿಹರಿಸದವು",
    "Newest first": "ಹೊಸದರಿಂದ ಹಳೆಯದಕ್ಕೆ",
    "Oldest first": "ಹಳೆಯದರಿಂದ ಹೊಸದಕ್ಕೆ",
    "Most urgent first": "ಅತ್ಯಂತ ತುರ್ತು ಮೊದಲು",
    "Zone ID": "ವಲಯ ID",
    "Meter ID": "ಮೀಟರ್ ID",
    "Meter Number": "ಮೀಟರ್ ಸಂಖ್ಯೆ",
    "Zone Name": "ವಲಯದ ಹೆಸರು",
    "Search": "ಹುಡುಕಿ",
    "Search by name, email, ID or zone...": "ಹೆಸರು, ಇಮೇಲ್, ID ಅಥವಾ ವಲಯದ ಮೂಲಕ ಹುಡುಕಿ...",
    "Search by zone, ID or admin...": "ವಲಯ, ID ಅಥವಾ ನಿರ್ವಾಹಕರ ಮೂಲಕ ಹುಡುಕಿ...",
    "Search alert ID, meter or description...": "ಎಚ್ಚರಿಕೆ ID, ಮೀಟರ್ ಅಥವಾ ವಿವರಣೆಯನ್ನು ಹುಡುಕಿ...",
    "Search alert, customer...": "ಎಚ್ಚರಿಕೆ ಅಥವಾ ಗ್ರಾಹಕರನ್ನು ಹುಡುಕಿ...",
    "Search description, resource, log id…": "ವಿವರಣೆ, ಸಂಪನ್ಮೂಲ ಅಥವಾ ಲಾಗ್ ID ಹುಡುಕಿ…",
    "View": "ವೀಕ್ಷಿಸಿ",
    "Create Zone": "ವಲಯ ರಚಿಸಿ",
    "Add New Zone": "ಹೊಸ ವಲಯ ಸೇರಿಸಿ",
    "Edit Zone": "ವಲಯ ಸಂಪಾದಿಸಿ",
    "Enter distribution zone details and coordinates.": "ವಿತರಣಾ ವಲಯದ ವಿವರಗಳನ್ನು ನಮೂದಿಸಿ.",
    "Zone Name *": "ವಲಯದ ಹೆಸರು *",
    "Location *": "ಸ್ಥಳ *",
    "Pincode *": "ಅಂಚೆ ಕೋಡ್ *",
    "Unassigned / Keep existing": "ನಿಯೋಜಿಸಿಲ್ಲ / ಈಗಿರುವುದನ್ನು ಉಳಿಸಿ",
    "View all alerts": "ಎಲ್ಲಾ ಎಚ್ಚರಿಕೆಗಳನ್ನು ವೀಕ್ಷಿಸಿ",
    "Filter": "ಫಿಲ್ಟರ್",
    "Reset filters": "ಫಿಲ್ಟರ್‌ಗಳನ್ನು ಮರುಹೊಂದಿಸಿ",
    "Rows per page": "ಪ್ರತಿ ಪುಟದ ಸಾಲುಗಳು",
    "payments": "ಪಾವತಿಗಳು",
    "meters": "ಮೀಟರ್‌ಗಳು",
    "zones": "ವಲಯಗಳು",
    "users": "ಬಳಕೆದಾರರು",
    "Loading...": "ಲೋಡ್ ಆಗುತ್ತಿದೆ...",
    "No data available": "ಯಾವುದೇ ಡೇಟಾ ಲಭ್ಯವಿಲ್ಲ",
    "No results found": "ಯಾವುದೇ ಫಲಿತಾಂಶಗಳು ಕಂಡುಬಂದಿಲ್ಲ",
    "No alerts found.": "ಯಾವುದೇ ಎಚ್ಚರಿಕೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
    "No zones match your search.": "ನಿಮ್ಮ ಹುಡುಕಾಟಕ್ಕೆ ಹೊಂದುವ ವಲಯಗಳಿಲ್ಲ.",
    "No meters found.": "ಯಾವುದೇ ಮೀಟರ್‌ಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
  },
  hi: {
    "Payment History": "भुगतान इतिहास",
    "Bills & payments": "बिल और भुगतान",
    "View your previous electricity bill payments.": "अपने पिछले बिजली बिल भुगतानों को देखें।",
    "Meter Data": "मीटर डेटा",
    "Monitor your electricity consumption across Day, Week, Month, and Year views.": "दिन, सप्ताह, महीने और वर्ष के अनुसार अपनी बिजली खपत देखें।",
    "Chart Reference Date": "चार्ट संदर्भ तिथि",
    "Table Start Date": "तालिका प्रारंभ तिथि",
    "Table End Date": "तालिका समाप्ति तिथि",
    "All Meters": "सभी मीटर",
    "Total Consumption": "कुल खपत",
    "Successful payments": "सफल भुगतान",
    "Most recent activity": "सबसे हाल की गतिविधि",
    "Transactions": "लेन-देन",
    "Your recent bill payment activity": "आपकी हाल की बिल भुगतान गतिविधि",
    "Transaction": "लेन-देन",
    "Bill": "बिल",
    "Date": "तिथि",
    "Method": "तरीका",
    "Amount": "राशि",
    "Receipt": "रसीद",
    "Download": "डाउनलोड",
    "Unavailable": "उपलब्ध नहीं",
    "No payments yet": "अभी तक कोई भुगतान नहीं",
    "Your completed and attempted payments will appear here.": "आपके पूरे किए गए और प्रयास किए गए भुगतान यहाँ दिखेंगे।",
    "Zone Admin": "ज़ोन व्यवस्थापक",
    "Location": "स्थान",
    "Pincode": "पिनकोड",
    "All Zones": "सभी ज़ोन",
    "All Statuses": "सभी स्थितियाँ",
    "All statuses": "सभी स्थितियाँ",
    "All Severities": "सभी गंभीरताएँ",
    "All severities": "सभी गंभीरताएँ",
    "All actions": "सभी कार्रवाइयाँ",
    "All results": "सभी परिणाम",
    "All rules": "सभी नियम",
    "Critical": "गंभीर",
    "High": "उच्च",
    "Medium": "मध्यम",
    "Low": "कम",
    "Open": "खुला",
    "Acknowledged": "स्वीकार किया गया",
    "Resolved": "हल किया गया",
    "Failed": "विफल",
    "Success": "सफल",
    "Failure": "विफलता",
    "Unresolved": "अनसुलझे",
    "Newest first": "नवीनतम पहले",
    "Oldest first": "सबसे पुराने पहले",
    "Most urgent first": "सबसे जरूरी पहले",
    "Zone ID": "ज़ोन ID",
    "Meter ID": "मीटर ID",
    "Meter Number": "मीटर नंबर",
    "Zone Name": "ज़ोन का नाम",
    "Search": "खोजें",
    "Search by name, email, ID or zone...": "नाम, ईमेल, ID या ज़ोन से खोजें...",
    "Search by zone, ID or admin...": "ज़ोन, ID या व्यवस्थापक से खोजें...",
    "Search alert ID, meter or description...": "अलर्ट ID, मीटर या विवरण खोजें...",
    "Search alert, customer...": "अलर्ट या ग्राहक खोजें...",
    "Search description, resource, log id…": "विवरण, संसाधन या लॉग ID खोजें…",
    "View": "देखें",
    "Create Zone": "ज़ोन बनाएँ",
    "Add New Zone": "नया ज़ोन जोड़ें",
    "Edit Zone": "ज़ोन संपादित करें",
    "Enter distribution zone details and coordinates.": "वितरण ज़ोन का विवरण दर्ज करें।",
    "Zone Name *": "ज़ोन का नाम *",
    "Location *": "स्थान *",
    "Pincode *": "पिनकोड *",
    "Unassigned / Keep existing": "नियुक्त नहीं / मौजूदा रखें",
    "View all alerts": "सभी अलर्ट देखें",
    "Filter": "फ़िल्टर",
    "Reset filters": "फ़िल्टर रीसेट करें",
    "Rows per page": "प्रति पृष्ठ पंक्तियाँ",
    "payments": "भुगतान",
    "meters": "मीटर",
    "zones": "ज़ोन",
    "users": "उपयोगकर्ता",
    "Loading...": "लोड हो रहा है...",
    "No data available": "कोई डेटा उपलब्ध नहीं",
    "No results found": "कोई परिणाम नहीं मिला",
    "No alerts found.": "कोई अलर्ट नहीं मिला।",
    "No zones match your search.": "आपकी खोज से मेल खाने वाला कोई ज़ोन नहीं है।",
    "No meters found.": "कोई मीटर नहीं मिला।",
  },
};

const LOCALE_DICTIONARY = {
  kn: { ...DICTIONARY.kn, ...SUPPLEMENTAL_DICTIONARY.kn },
  hi: { ...DICTIONARY.hi, ...SUPPLEMENTAL_DICTIONARY.hi },
};

const NORMALIZED_DICTIONARY = {
  kn: new Map(Object.entries(LOCALE_DICTIONARY.kn).map(([source, target]) => [source.trim().replace(/\s+/g, " ").toLocaleLowerCase("en"), target])),
  hi: new Map(Object.entries(LOCALE_DICTIONARY.hi).map(([source, target]) => [source.trim().replace(/\s+/g, " ").toLocaleLowerCase("en"), target])),
};

export function translateText(language: AppLanguage, text: string): string {
  if (language === "en") return text;
  const dictionary = LOCALE_DICTIONARY[language];
  const normalized = text.trim().replace(/\s+/g, " ");
  return dictionary[text] ?? dictionary[normalized] ?? NORMALIZED_DICTIONARY[language].get(normalized.toLocaleLowerCase("en")) ?? text;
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

const originalTextMap = new WeakMap<Text, { original: string; rendered: string }>();
const originalAttributeMap = new WeakMap<Element, Map<string, { original: string; rendered: string }>>();
const TRANSLATABLE_ATTRIBUTES = ["placeholder", "title", "aria-label", "aria-description", "alt"] as const;

export function useTranslateDom(
  containerRef: RefObject<HTMLElement | null>,
  language: AppLanguage,
) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    let applying = false;
    let disposed = false;
    let translationTimer = 0;
    const pendingTranslations = new Set<string>();

    const scheduleTranslations = (texts: string[]) => {
      texts.forEach((text) => pendingTranslations.add(text));
      if (translationTimer || pendingTranslations.size === 0) return;
      translationTimer = window.setTimeout(() => {
        translationTimer = 0;
        const batch = Array.from(pendingTranslations);
        pendingTranslations.clear();
        void translateBatch(language, batch).then((result) => {
          if (!disposed && result.size > 0) applyTranslations();
        });
      }, 0);
    };

    const applyTranslations = () => {
      if (applying) return;
      applying = true;
      try {
        const untranslated: string[] = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const textNode = node as Text;
          const parentTag = textNode.parentElement?.tagName;
          const isExternalMapText = Boolean(textNode.parentElement?.closest(".zone-google-map"));
          if (parentTag !== "SCRIPT" && parentTag !== "STYLE" && !isExternalMapText) {
            const current = textNode.nodeValue ?? "";
            const previous = originalTextMap.get(textNode);
            const original = previous && current === previous.rendered ? previous.original : current;
            const trimmed = original.trim();
            if (trimmed) {
              const local = translateText(language, trimmed);
              const cached = getCachedTranslation(language, trimmed);
              const translated = local !== trimmed ? local : cached ?? trimmed;
              const leading = original.slice(0, original.indexOf(trimmed));
              const trailing = original.slice(original.indexOf(trimmed) + trimmed.length);
              const nextValue = `${leading}${translated}${trailing}`;
              if (translated !== trimmed || previous) {
                originalTextMap.set(textNode, { original, rendered: nextValue });
                if (current !== nextValue) textNode.nodeValue = nextValue;
              } else if (language !== "en" && canTranslateText(trimmed)) {
                untranslated.push(trimmed);
              }
            }
          }
          node = walker.nextNode();
        }

        const elements = [root, ...Array.from(root.querySelectorAll("*"))];
        for (const element of elements) {
          if (element.closest(".zone-google-map")) continue;
          for (const attribute of TRANSLATABLE_ATTRIBUTES) {
            const current = element.getAttribute(attribute);
            if (current === null || !current.trim()) continue;
            let originals = originalAttributeMap.get(element);
            if (!originals) {
              originals = new Map<string, { original: string; rendered: string }>();
              originalAttributeMap.set(element, originals);
            }
            const previous = originals.get(attribute);
            const original = previous && current === previous.rendered ? previous.original : current;
            const local = translateText(language, original);
            const cached = getCachedTranslation(language, original.trim());
            const translated = local !== original ? local : cached ?? original;
            if (translated !== original || previous) {
              originals.set(attribute, { original, rendered: translated });
              if (current !== translated) element.setAttribute(attribute, translated);
            } else if (language !== "en" && canTranslateText(original)) {
              untranslated.push(original.trim());
            }
          }
        }
        scheduleTranslations(untranslated);
      } finally {
        applying = false;
      }
    };

    applyTranslations();

    const observer = new MutationObserver(() => {
      applyTranslations();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRIBUTES],
    });

    return () => {
      disposed = true;
      window.clearTimeout(translationTimer);
      observer.disconnect();
    };
  }, [containerRef, language]);
}
