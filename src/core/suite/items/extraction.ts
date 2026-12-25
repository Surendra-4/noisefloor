import type { SuiteItem } from '..';

export const extractionItems: SuiteItem[] = [
  {
    id: 'extraction-001',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "name" (string), "age" (integer), "city" (string).\n\nMessage: "Hi, I\'m Priya Raman, 34, and I just moved to Leeds last spring."',
    checks: [{ type: 'json_equals', value: { name: 'Priya Raman', age: 34, city: 'Leeds' } }],
    reference: '```json\n{"name": "Priya Raman", "age": 34, "city": "Leeds"}\n```',
    wrong: '{"name": "Priya Raman", "age": "34", "city": "Leeds"}',
  },
  {
    id: 'extraction-002',
    category: 'extraction',
    prompt:
      'Today is Tuesday 2024-03-12. Extract a JSON object with exactly these keys: "date" (YYYY-MM-DD) and "time" (24-hour HH:MM).\n\nNote: "Dentist moved to two weeks from today, 4:15 in the afternoon."',
    checks: [{ type: 'json_equals', value: { date: '2024-03-26', time: '16:15' } }],
    reference: 'Two weeks after 2024-03-12 is 2024-03-26.\n\n{"date": "2024-03-26", "time": "16:15"}',
    wrong: '{"date": "2024-03-26", "time": "04:15"}',
  },
  {
    id: 'extraction-003',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these boolean keys: "attending", "vegetarian", "allergic_to_nuts".\n\nRSVP: "Count me in for Saturday! Not vegetarian, though I do avoid pork. No nut allergy, but shellfish is a hard no."',
    checks: [{ type: 'json_equals', value: { attending: true, vegetarian: false, allergic_to_nuts: false } }],
    reference: '{"attending": true, "vegetarian": false, "allergic_to_nuts": false}',
    wrong: '{"attending": true, "vegetarian": false, "allergic_to_nuts": true}',
  },
  {
    id: 'extraction-004',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys, each a number in kilograms: "flour_kg", "sugar_kg", "butter_kg".\n\nRecipe: "750 g flour, 0.2 kg sugar, 125 g butter (the original called for 150 g; we reduced it)."',
    checks: [{ type: 'json_equals', value: { flour_kg: 0.75, sugar_kg: 0.2, butter_kg: 0.125 } }],
    reference: '```json\n{\n  "flour_kg": 0.75,\n  "sugar_kg": 0.2,\n  "butter_kg": 0.125\n}\n```',
    wrong: '{"flour_kg": 0.75, "sugar_kg": 0.2, "butter_kg": 0.15}',
  },
  {
    id: 'extraction-005',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "invoice_number" (string, as written) and "total_usd" (number, the amount due including shipping).\n\nInvoice INV-20931: 3 × widget @ $12.50, 2 × gasket @ $4.25, shipping $7.00. The earlier quote of $52.00 is void.',
    checks: [{ type: 'json_equals', value: { invoice_number: 'INV-20931', total_usd: 53 } }],
    reference: '37.50 + 8.50 + 7.00 = 53.00\n\n{"invoice_number": "INV-20931", "total_usd": 53.00}',
    wrong: '{"invoice_number": "INV-20931", "total_usd": 52.00}',
  },
  {
    id: 'extraction-006',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "email", "phone", "company" (strings, or null when the text does not state them).\n\nSignature: "— Marco Bellini, Sales Lead, marco.b@mail.example"',
    checks: [{ type: 'json_equals', value: { email: 'marco.b@mail.example', phone: null, company: null } }],
    reference: '{"email": "marco.b@mail.example", "phone": null, "company": null}',
    wrong: '{"email": "marco.b@mail.example", "phone": null, "company": "Mail"}',
  },
  {
    id: 'extraction-007',
    category: 'extraction',
    prompt:
      'From this log line, extract a JSON object with exactly these keys: "level" (lowercase), "service", "status_code" (integer), "duration_ms" (integer).\n\n2024-05-02T10:14:07Z WARN [payments-api] POST /v1/charge -> 502 in 1.84s (retry 2/3)',
    checks: [{ type: 'json_equals', value: { level: 'warn', service: 'payments-api', status_code: 502, duration_ms: 1840 } }],
    reference: '{"level": "warn", "service": "payments-api", "status_code": 502, "duration_ms": 1840}',
    wrong: '{"level": "warn", "service": "payments-api", "status_code": 502, "duration_ms": 1.84}',
  },
  {
    id: 'extraction-008',
    category: 'extraction',
    prompt:
      'From this timesheet, extract a JSON object with exactly these keys: "total_hours" (number) and "days_worked" (integer).\n\nMon 2h 30m · Tue 105 minutes · Wed off · Thu 1.25 h',
    checks: [{ type: 'json_equals', value: { total_hours: 5.5, days_worked: 3 } }],
    reference: '2.5 + 1.75 + 1.25 = 5.5 hours over three days.\n\n```json\n{"total_hours": 5.5, "days_worked": 3}\n```',
    wrong: '{"total_hours": 5.5, "days_worked": 4}',
  },
  {
    id: 'extraction-009',
    category: 'extraction',
    prompt:
      'Extract the action items from these 2024 meeting notes as JSON of the form {"actions": [{"owner": "<first name>", "due": "YYYY-MM-DD"}]}, in the order they appear. Include only tasks someone agreed to do.\n\nNotes: "Sam will send the deck by June 3. Lena to book the venue, deadline 10 June. We decided NOT to hire a caterer. Omar: draft budget, due 2024-06-07."',
    checks: [
      {
        type: 'json_equals',
        value: {
          actions: [
            { owner: 'Sam', due: '2024-06-03' },
            { owner: 'Lena', due: '2024-06-10' },
            { owner: 'Omar', due: '2024-06-07' },
          ],
        },
      },
    ],
    reference:
      '{"actions": [{"owner": "Sam", "due": "2024-06-03"}, {"owner": "Lena", "due": "2024-06-10"}, {"owner": "Omar", "due": "2024-06-07"}]}',
    wrong:
      '{"actions": [{"owner": "Sam", "due": "2024-06-03"}, {"owner": "Omar", "due": "2024-06-07"}, {"owner": "Lena", "due": "2024-06-10"}]}',
  },
  {
    id: 'extraction-010',
    category: 'extraction',
    prompt:
      'Dates in this booking are day/month/year. Extract a JSON object with exactly these keys: "check_in" and "check_out" (YYYY-MM-DD) and "nights" (integer).\n\nBooking: "Arriving 03/04/2024, leaving 07/04/2024."',
    checks: [{ type: 'json_equals', value: { check_in: '2024-04-03', check_out: '2024-04-07', nights: 4 } }],
    reference: '{"check_in": "2024-04-03", "check_out": "2024-04-07", "nights": 4}',
    wrong: '{"check_in": "2024-03-04", "check_out": "2024-07-04", "nights": 122}',
  },
  {
    id: 'extraction-011',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "product" (one of "router", "modem", "extender"), "issue" (one of "no_power", "slow", "drops", "login"), "under_warranty" (boolean), "order_id" (string or null).\n\nTicket: "My extender keeps disconnecting every hour or so. Bought it 14 months ago and the warranty was 12 months. I don\'t have the order number anymore."',
    checks: [{ type: 'json_equals', value: { product: 'extender', issue: 'drops', under_warranty: false, order_id: null } }],
    reference: '{"product": "extender", "issue": "drops", "under_warranty": false, "order_id": null}',
    wrong: '{"product": "extender", "issue": "drops", "under_warranty": true, "order_id": null}',
  },
  {
    id: 'extraction-012',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "attendees" (integer) and "budget_eur" (number).\n\nEmail: "We expect 120 people. Sorry, correction: 112 after the cancellations. The budget stays at 4.500,00 € (we use European number formatting)."',
    checks: [{ type: 'json_equals', value: { attendees: 112, budget_eur: 4500 } }],
    reference: '{"attendees": 112, "budget_eur": 4500.00}',
    wrong: '{"attendees": 112, "budget_eur": 4.5}',
  },
  {
    id: 'extraction-013',
    category: 'extraction',
    prompt:
      'Reply with only a JSON object, no code fences and no other text, with exactly these keys: "weight_kg" (number, rounded to 2 decimal places), "fragile" (boolean), "postcode" (string).\n\nLabel: "WT: 2 lb 8 oz • HANDLE WITH CARE, NOT FRAGILE • DEST: 4 Mill Lane, Bath BA1 1AA"',
    checks: [
      { type: 'json_valid' },
      { type: 'json_equals', value: { weight_kg: 1.13, fragile: false, postcode: 'BA1 1AA' } },
    ],
    reference: '{"weight_kg": 1.13, "fragile": false, "postcode": "BA1 1AA"}',
    wrong: '```json\n{"weight_kg": 1.13, "fragile": false, "postcode": "BA1 1AA"}\n```',
  },
  {
    id: 'extraction-014',
    category: 'extraction',
    prompt:
      'Extract a JSON object {"phones": [...]} listing the current phone numbers in this text in E.164 format (a plus sign then digits only), in order of appearance.\n\n"Call the London office on 020 7946 0018 or my mobile 07700 900123 (both UK). The old number 020 7946 0999 no longer works."',
    checks: [{ type: 'json_equals', value: { phones: ['+442079460018', '+447700900123'] } }],
    reference: '{"phones": ["+442079460018", "+447700900123"]}',
    wrong: '{"phones": ["+442079460018", "+447700900123", "+442079460999"]}',
  },
  {
    id: 'extraction-015',
    category: 'extraction',
    prompt:
      'Reply with only a JSON object, no code fences and no other text, with exactly these keys: "model" (string), "ram_gb" (integer), "storage_gb" (integer, 1 TB = 1000 GB), "touchscreen" (boolean).\n\nSpec: "Model: Arlo X14. 16GB RAM, 1TB SSD, no touch display."',
    checks: [
      { type: 'json_valid' },
      { type: 'json_equals', value: { model: 'Arlo X14', ram_gb: 16, storage_gb: 1000, touchscreen: false } },
    ],
    reference: '{\n  "model": "Arlo X14",\n  "ram_gb": 16,\n  "storage_gb": 1000,\n  "touchscreen": false\n}',
    wrong: 'Here is the extracted data:\n{"model": "Arlo X14", "ram_gb": 16, "storage_gb": 1000, "touchscreen": false}',
  },
  {
    id: 'extraction-016',
    category: 'extraction',
    prompt:
      'Today is 2024-09-01. Extract a JSON object with exactly these keys: "name" (string) and "age" (integer, completed years as of today).\n\nForm: "Name: Tomasz Wielki | DOB: 1990-09-02"',
    checks: [{ type: 'json_equals', value: { name: 'Tomasz Wielki', age: 33 } }],
    reference: 'His 34th birthday is tomorrow, so he is still 33.\n\n{"name": "Tomasz Wielki", "age": 33}',
    wrong: '{"name": "Tomasz Wielki", "age": 34}',
  },
  {
    id: 'extraction-017',
    category: 'extraction',
    prompt:
      'Reply with only a JSON object, no code fences and no other text, with exactly these keys: "discount_percent" (number, the percentage stated in the ad) and "final_price" (number, in pounds, after every discount).\n\nAd: "Was £80, now 25% off, plus an extra £5 off at checkout."',
    checks: [
      { type: 'json_valid' },
      { type: 'json_equals', value: { discount_percent: 25, final_price: 55 } },
    ],
    reference: '{"discount_percent": 25, "final_price": 55.00}',
    wrong: '{"discount_percent": 25, "final_price": 60}',
  },
  {
    id: 'extraction-018',
    category: 'extraction',
    prompt:
      'Extract a JSON object with exactly these keys: "street", "postal_code", "city" (each as written in the address) and "country_code" (ISO 3166-1 alpha-2).\n\nShip to: "Rua Augusta 27, 1100-048 Lisboa, Portugal"',
    checks: [
      { type: 'json_equals', value: { street: 'Rua Augusta 27', postal_code: '1100-048', city: 'Lisboa', country_code: 'PT' } },
    ],
    reference: '{"street": "Rua Augusta 27", "postal_code": "1100-048", "city": "Lisboa", "country_code": "PT"}',
    wrong: '{"street": "Rua Augusta 27", "postal_code": "1100-048", "city": "Lisbon", "country_code": "PT"}',
  },
  {
    id: 'extraction-019',
    category: 'extraction',
    prompt:
      'Reply with only a JSON object, no code fences and no other text, with exactly these keys: "title" (string), "salary_min" and "salary_max" (integers, annual USD), "remote" (boolean), "visa_sponsorship" (boolean, or null if not mentioned).\n\nPosting: "Senior Data Engineer. $140k–$165k/yr, fully remote within the US."',
    checks: [
      { type: 'json_valid' },
      {
        type: 'json_equals',
        value: { title: 'Senior Data Engineer', salary_min: 140000, salary_max: 165000, remote: true, visa_sponsorship: null },
      },
    ],
    reference:
      '{"title": "Senior Data Engineer", "salary_min": 140000, "salary_max": 165000, "remote": true, "visa_sponsorship": null}',
    wrong:
      '{"title": "Senior Data Engineer", "salary_min": 140000, "salary_max": 165000, "remote": true, "visa_sponsorship": false}',
  },
  {
    id: 'extraction-020',
    category: 'extraction',
    prompt:
      'Reply with only a JSON object, no code fences and no other text, with exactly these keys: "products" (integer, number of distinct products) and "units" (integer, the sum of the quantities).\n\nOrder: "2x oat milk, 1x rye bread, 3x oat milk, 1x eggs (dozen)"',
    checks: [
      { type: 'json_valid' },
      { type: 'json_equals', value: { products: 3, units: 7 } },
    ],
    reference: '{"products": 3, "units": 7}',
    wrong: '{"products": 4, "units": 7}',
  },
];
