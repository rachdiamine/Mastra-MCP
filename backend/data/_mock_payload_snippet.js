const MOCK_PAYLOAD = {
  "reason": "Quote draft ready for review. Please verify pricing and selections.",
  "customerInfo": {
    "senderName": "Amine Rachdi",
    "senderCompany": "RegulX",
    "senderEmail": "inquiries@realtimetypeapprovals.com",
    "endCustomer": "Client of SGS",
    "isSameAsSender": false,
    "ticketNumber": "ACE-TEST",
    "ticketUrl": "https://example.com/ticket/test",
    "subject": "Test: 4G T-Box quote for 16 African countries"
  },
  "quoteLines": [
    {
      "lineItemIndex": 0,
      "model": "4G T-Box",
      "country": "Benin",
      "countryCode": "BJ",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5534,
        "countryCode": "BJ",
        "country": "Benin",
        "displayName": "[Ben.1] Benin (regular, New, Certificate)",
        "price": 1200,
        "leadtimeWeeks": "6",
        "sampleNeeded": "1",
        "validityYears": "5",
        "requirements": "CE File, Manufacturer Business License  Sample Waiver possible",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5534,
          "countryCode": "BJ",
          "country": "Benin",
          "displayName": "[Ben.1] Benin (regular, New, Certificate)",
          "price": 1200,
          "leadtimeWeeks": "6",
          "sampleNeeded": "1",
          "validityYears": "5",
          "requirements": "CE File, Manufacturer Business License  Sample Waiver possible",
          "sampleReturn": ""
        },
        {
          "itemId": 5625,
          "countryCode": "BJ",
          "country": "Benin",
          "displayName": "[Ben.2] Benin (regular, renew, Certificate)",
          "price": 1200,
          "leadtimeWeeks": "6",
          "sampleNeeded": "1",
          "validityYears": "5",
          "requirements": "CE File, Manufacturer Business License; Sample Waiver possible",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 1,
      "model": "4G T-Box",
      "country": "Burkina Faso",
      "countryCode": "BF",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5535,
        "countryCode": "BF",
        "country": "Burkina Faso",
        "displayName": "[Bur.1] Burkina Faso (regular, New, certicate)",
        "price": 650,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Not Needed",
        "validityYears": "5",
        "requirements": "CE File,LoA",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5535,
          "countryCode": "BF",
          "country": "Burkina Faso",
          "displayName": "[Bur.1] Burkina Faso (regular, New, certicate)",
          "price": 650,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE File,LoA",
          "sampleReturn": ""
        },
        {
          "itemId": 5626,
          "countryCode": "BF",
          "country": "Burkina Faso",
          "displayName": "[Bur.2] Burkina Faso (regular, renew, certicate)",
          "price": 650,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 2,
      "model": "4G T-Box",
      "country": "Cape Verde",
      "countryCode": "CV",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5538,
        "countryCode": "CV",
        "country": "Cape Verde",
        "displayName": "[Cap.1] Cape Verde (regular, New, Certificate)",
        "price": 350,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Not Needed",
        "validityYears": "unlimited",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5538,
          "countryCode": "CV",
          "country": "Cape Verde",
          "displayName": "[Cap.1] Cape Verde (regular, New, Certificate)",
          "price": 350,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 3,
      "model": "4G T-Box",
      "country": "Côte d'Ivoire",
      "countryCode": "CI",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5562,
        "countryCode": "CI",
        "country": "Ivory Coast (Cote D'Ivoire)",
        "displayName": "[Ivo.1] Ivory Coast (regular, New, Certificate)",
        "price": 900,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Waived",
        "validityYears": "5",
        "requirements": "CE File",
        "sampleReturn": "Yes"
      },
      "allEntries": [
        {
          "itemId": 5562,
          "countryCode": "CI",
          "country": "Ivory Coast (Cote D'Ivoire)",
          "displayName": "[Ivo.1] Ivory Coast (regular, New, Certificate)",
          "price": 900,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Waived",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": "Yes"
        },
        {
          "itemId": 5638,
          "countryCode": "CI",
          "country": "Ivory Coast (Cote D'Ivoire)",
          "displayName": "[Ivo.2] Ivory Coast (smartphone tablet, New, Certificate)",
          "price": 900,
          "leadtimeWeeks": "4",
          "sampleNeeded": "1",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": "Yes"
        }
      ]
    },
    {
      "lineItemIndex": 4,
      "model": "4G T-Box",
      "country": "The Gambia",
      "countryCode": "GM",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5576,
        "countryCode": "GM",
        "country": "Gambia",
        "displayName": "[Gam.1] Gambia (regular, New, Certificate)",
        "price": 600,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Not Needed",
        "validityYears": "2",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5576,
          "countryCode": "GM",
          "country": "Gambia",
          "displayName": "[Gam.1] Gambia (regular, New, Certificate)",
          "price": 600,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "2",
          "requirements": "CE File",
          "sampleReturn": ""
        },
        {
          "itemId": 5643,
          "countryCode": "GM",
          "country": "Gambia",
          "displayName": "[gam.2] Gambia (regular, renew, Certificate)",
          "price": 600,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "2",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 5,
      "model": "4G T-Box",
      "country": "Ghana",
      "countryCode": "GH",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5572,
        "countryCode": "GH",
        "country": "Ghana",
        "displayName": "[Gha.1] Ghana (regular, New, Certificate)",
        "price": 1050,
        "leadtimeWeeks": "8",
        "sampleNeeded": "1",
        "validityYears": "Unlimited",
        "requirements": "CE File, LoA",
        "sampleReturn": "No"
      },
      "allEntries": [
        {
          "itemId": 5572,
          "countryCode": "GH",
          "country": "Ghana",
          "displayName": "[Gha.1] Ghana (regular, New, Certificate)",
          "price": 1050,
          "leadtimeWeeks": "8",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE File, LoA",
          "sampleReturn": "No"
        },
        {
          "itemId": 5641,
          "countryCode": "GH",
          "country": "Ghana",
          "displayName": "[Gha.2] Ghana (Non SRD, New, Certificate)",
          "price": 1050,
          "leadtimeWeeks": "8",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE File, LoA",
          "sampleReturn": "No"
        },
        {
          "itemId": 5642,
          "countryCode": "GH",
          "country": "Ghana",
          "displayName": "[Gha.3] Ghana (regular, Update, Certificate)",
          "price": 700,
          "leadtimeWeeks": "8",
          "sampleNeeded": "Waived",
          "validityYears": "Unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 6,
      "model": "4G T-Box",
      "country": "Guinea",
      "countryCode": "GN",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5595,
        "countryCode": "GN",
        "country": "Guinea",
        "displayName": "[Gui.1] Guinea (SRD Medical GPS, New, Certificate)",
        "price": 1700,
        "leadtimeWeeks": "6",
        "sampleNeeded": "1",
        "validityYears": "Unlimited",
        "requirements": "CE file, LoA in the name of certificate holder, Sample waiver is possible for non valuable products",
        "sampleReturn": "Yes"
      },
      "allEntries": [
        {
          "itemId": 5595,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.1] Guinea (SRD Medical GPS, New, Certificate)",
          "price": 1700,
          "leadtimeWeeks": "6",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file, LoA in the name of certificate holder, Sample waiver is possible for non valuable products",
          "sampleReturn": "Yes"
        },
        {
          "itemId": 5610,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.2] Guinea (Smartphone Notebook Laptop, New, certicate)",
          "price": 2800,
          "leadtimeWeeks": "6-8",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file, LoA in the name of certificate holder, ",
          "sampleReturn": "No"
        },
        {
          "itemId": 5611,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.3] Guinea (routers switch CPE, Update, certicate)",
          "price": 2500,
          "leadtimeWeeks": "6-8",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file",
          "sampleReturn": "Yes"
        },
        {
          "itemId": 5612,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.4] Guinea (Fixed Terminals, TVs, Desktop , New, Certificate)",
          "price": 1900,
          "leadtimeWeeks": "6-8",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file, LoA in the name of certificate holder,  Sample waiver for non valuable products",
          "sampleReturn": "No"
        },
        {
          "itemId": 5613,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.5] Guinea (Core Network Equiments: Server, router, Metro switch, New, certicate)",
          "price": 5800,
          "leadtimeWeeks": "6",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file",
          "sampleReturn": "No"
        },
        {
          "itemId": 5614,
          "countryCode": "GN",
          "country": "Guinea",
          "displayName": "[Gui.6] Guinea (Set Top Box, New, certicate)",
          "price": 2600,
          "leadtimeWeeks": "6",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file, LoA in the name of certificate holder, Sample waiver is possible for non valuable products",
          "sampleReturn": "Yes"
        }
      ]
    },
    {
      "lineItemIndex": 7,
      "model": "4G T-Box",
      "country": "Guinea-Bissau",
      "countryCode": "GW",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5545,
        "countryCode": "GW",
        "country": "Guinea Bissau",
        "displayName": "[GBis.01] Guinea Bissau (regular, New, Certificate)",
        "price": 940,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Not Needed",
        "validityYears": "5",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5545,
          "countryCode": "GW",
          "country": "Guinea Bissau",
          "displayName": "[GBis.01] Guinea Bissau (regular, New, Certificate)",
          "price": 940,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": ""
        },
        {
          "itemId": 5633,
          "countryCode": "GW",
          "country": "Guinea Bissau",
          "displayName": "[Gbis.02] Guinea Bissau (regular, renew, Certificate)",
          "price": 940,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 8,
      "model": "4G T-Box",
      "country": "Libya",
      "countryCode": "LY",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5646,
        "countryCode": "LY",
        "country": "Libya",
        "displayName": "[Liby.1] Libya (regular, New, Certificate)",
        "price": 950,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Not Needed",
        "validityYears": "5",
        "requirements": "CE file",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5646,
          "countryCode": "LY",
          "country": "Libya",
          "displayName": "[Liby.1] Libya (regular, New, Certificate)",
          "price": 950,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE file",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 9,
      "model": "4G T-Box",
      "country": "Mali",
      "countryCode": "ML",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5552,
        "countryCode": "ML",
        "country": "Mali",
        "displayName": "[Mali.1] Mali (regular, New, certicate)",
        "price": 750,
        "leadtimeWeeks": "4",
        "sampleNeeded": "Waived",
        "validityYears": "5",
        "requirements": "CE File",
        "sampleReturn": "No"
      },
      "allEntries": [
        {
          "itemId": 5552,
          "countryCode": "ML",
          "country": "Mali",
          "displayName": "[Mali.1] Mali (regular, New, certicate)",
          "price": 750,
          "leadtimeWeeks": "4",
          "sampleNeeded": "Waived",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": "No"
        }
      ]
    },
    {
      "lineItemIndex": 10,
      "model": "4G T-Box",
      "country": "Mauritania",
      "countryCode": "MR",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5553,
        "countryCode": "MR",
        "country": "Mauritania",
        "displayName": "[Mr.1] Mauritania (regular, New, Certificate)",
        "price": 650,
        "leadtimeWeeks": "3",
        "sampleNeeded": "Not Needed",
        "validityYears": "5",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5553,
          "countryCode": "MR",
          "country": "Mauritania",
          "displayName": "[Mr.1] Mauritania (regular, New, Certificate)",
          "price": 650,
          "leadtimeWeeks": "3",
          "sampleNeeded": "Not Needed",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 11,
      "model": "4G T-Box",
      "country": "Niger",
      "countryCode": "NE",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5581,
        "countryCode": "NE",
        "country": "Niger",
        "displayName": "[Niger.1] Niger (Device with one mode, New, Certificate)",
        "price": 1100,
        "leadtimeWeeks": "8",
        "sampleNeeded": "2",
        "validityYears": "3",
        "requirements": "CE file; Incountry tests if required will be quoted separately",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5581,
          "countryCode": "NE",
          "country": "Niger",
          "displayName": "[Niger.1] Niger (Device with one mode, New, Certificate)",
          "price": 1100,
          "leadtimeWeeks": "8",
          "sampleNeeded": "2",
          "validityYears": "3",
          "requirements": "CE file; Incountry tests if required will be quoted separately",
          "sampleReturn": ""
        },
        {
          "itemId": 5582,
          "countryCode": "NE",
          "country": "Niger",
          "displayName": "[Niger.2] Niger (Device with 2RF+, New, Certificate)",
          "price": 1250,
          "leadtimeWeeks": "8",
          "sampleNeeded": "2",
          "validityYears": "3",
          "requirements": "CE file; Incountry tests if required will be quoted separately",
          "sampleReturn": "No commitment"
        },
        {
          "itemId": 5589,
          "countryCode": "NE",
          "country": "Niger",
          "displayName": "[Niger.3] Niger ARCEP 3RF",
          "price": 1500,
          "leadtimeWeeks": "8",
          "sampleNeeded": "2",
          "validityYears": "3",
          "requirements": "CE file; Incountry tests if required will be quoted separately",
          "sampleReturn": "No commitment"
        },
        {
          "itemId": 5590,
          "countryCode": "NE",
          "country": "Niger",
          "displayName": "[Niger.4] Niger",
          "price": 1750,
          "leadtimeWeeks": "8",
          "sampleNeeded": "1",
          "validityYears": "3",
          "requirements": "CE file; Incountry tests if required will be quoted separately",
          "sampleReturn": "No commitment"
        },
        {
          "itemId": 5591,
          "countryCode": "NE",
          "country": "Niger",
          "displayName": "[Niger.5] Niger",
          "price": 2000,
          "leadtimeWeeks": "8",
          "sampleNeeded": "2",
          "validityYears": "3",
          "requirements": "CE file; Incountry tests if required will be quoted separately",
          "sampleReturn": "No commitment"
        }
      ]
    },
    {
      "lineItemIndex": 12,
      "model": "4G T-Box",
      "country": "Nigeria",
      "countryCode": "NG",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5564,
        "countryCode": "NG",
        "country": "Nigeria",
        "displayName": "[Nig.1] Nigeria (KES Autoradio BT Wifi, New, Certificate)",
        "price": 2950,
        "leadtimeWeeks": "4",
        "sampleNeeded": "1",
        "validityYears": "Unlimited",
        "requirements": "CE file. Sample waiver possible",
        "sampleReturn": "No"
      },
      "allEntries": [
        {
          "itemId": 5564,
          "countryCode": "NG",
          "country": "Nigeria",
          "displayName": "[Nig.1] Nigeria (KES Autoradio BT Wifi, New, Certificate)",
          "price": 2950,
          "leadtimeWeeks": "4",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file. Sample waiver possible",
          "sampleReturn": "No"
        },
        {
          "itemId": 5565,
          "countryCode": "NG",
          "country": "Nigeria",
          "displayName": "[Nig.2] Nigeria (Tablet, New, Certificate)",
          "price": 4200,
          "leadtimeWeeks": "4",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file",
          "sampleReturn": "No"
        },
        {
          "itemId": 5593,
          "countryCode": "NG",
          "country": "Nigeria",
          "displayName": "[Nig.4] Nigeria (laptop or desktop, New, Certificate)",
          "price": 4800,
          "leadtimeWeeks": "4",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file",
          "sampleReturn": "No"
        },
        {
          "itemId": 5596,
          "countryCode": "NG",
          "country": "Nigeria",
          "displayName": "[Nig.3] Nigeria (Smartphone, New, Certificate)",
          "price": 2950,
          "leadtimeWeeks": "4",
          "sampleNeeded": "1",
          "validityYears": "Unlimited",
          "requirements": "CE file",
          "sampleReturn": "No"
        }
      ]
    },
    {
      "lineItemIndex": 13,
      "model": "4G T-Box",
      "country": "Senegal",
      "countryCode": "SN",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5605,
        "countryCode": "SN",
        "country": "Senegal",
        "displayName": "[Sen.1] Senegal (regular, New, Certificate)",
        "price": 940,
        "leadtimeWeeks": "5",
        "sampleNeeded": "Not Needed",
        "validityYears": "Undefined",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5605,
          "countryCode": "SN",
          "country": "Senegal",
          "displayName": "[Sen.1] Senegal (regular, New, Certificate)",
          "price": 940,
          "leadtimeWeeks": "5",
          "sampleNeeded": "Not Needed",
          "validityYears": "Undefined",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 14,
      "model": "4G T-Box",
      "country": "Sierra Leone",
      "countryCode": "SL",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5560,
        "countryCode": "SL",
        "country": "Sierra Leone",
        "displayName": "[Sie.1] Sierra Leone (SRD, New, Certificate)",
        "price": 900,
        "leadtimeWeeks": "5",
        "sampleNeeded": "Not Needed",
        "validityYears": "Unlimited",
        "requirements": "CE File",
        "sampleReturn": ""
      },
      "allEntries": [
        {
          "itemId": 5560,
          "countryCode": "SL",
          "country": "Sierra Leone",
          "displayName": "[Sie.1] Sierra Leone (SRD, New, Certificate)",
          "price": 900,
          "leadtimeWeeks": "5",
          "sampleNeeded": "Not Needed",
          "validityYears": "Unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        },
        {
          "itemId": 5618,
          "countryCode": "SL",
          "country": "Sierra Leone",
          "displayName": "[Sie.2] Sierra Leone (Tablet Smartphone, New, Certificate)",
          "price": 1200,
          "leadtimeWeeks": "5",
          "sampleNeeded": "Not Needed",
          "validityYears": "Unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        },
        {
          "itemId": 5619,
          "countryCode": "SL",
          "country": "Sierra Leone",
          "displayName": "[Sie.3] Sierra Leone (IT Networking, New, certicate)",
          "price": 1500,
          "leadtimeWeeks": "5",
          "sampleNeeded": "Not Needed",
          "validityYears": "Unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        },
        {
          "itemId": 5620,
          "countryCode": "SL",
          "country": "Sierra Leone",
          "displayName": "[Sie.4] Sierra Leone (Network equipment, Update, certicate)",
          "price": 2000,
          "leadtimeWeeks": "5",
          "sampleNeeded": "Not Needed",
          "validityYears": "Unlimited",
          "requirements": "CE File",
          "sampleReturn": ""
        }
      ]
    },
    {
      "lineItemIndex": 15,
      "model": "4G T-Box",
      "country": "Togo",
      "countryCode": "TG",
      "serviceType": "new",
      "quantity": 1,
      "selectedEntry": {
        "itemId": 5566,
        "countryCode": "TG",
        "country": "Togo",
        "displayName": "[Tog.1] Togo (regular, New, Certificate)",
        "price": 1250,
        "leadtimeWeeks": "5",
        "sampleNeeded": "1",
        "validityYears": "5",
        "requirements": "CE File",
        "sampleReturn": "Yes"
      },
      "allEntries": [
        {
          "itemId": 5566,
          "countryCode": "TG",
          "country": "Togo",
          "displayName": "[Tog.1] Togo (regular, New, Certificate)",
          "price": 1250,
          "leadtimeWeeks": "5",
          "sampleNeeded": "1",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": "Yes"
        },
        {
          "itemId": 5639,
          "countryCode": "TG",
          "country": "Togo",
          "displayName": "[Tog.2] Togo (regular, renew, Certificate)",
          "price": 1250,
          "leadtimeWeeks": "5",
          "sampleNeeded": "1",
          "validityYears": "5",
          "requirements": "CE File",
          "sampleReturn": "Yes"
        }
      ]
    }
  ],
  "questions": [
    "Please advise all of the countries that requires local test or sample inspection, and advise what kind of accessories will be needed",
    "Kindly share the quotation with lead time and sample/accessory requirement for Niger",
    "Also could you please advise if any of these countries has any special requirement for 4G products?"
  ],
  "ticketUrl": "https://example.com/ticket/test"
};
