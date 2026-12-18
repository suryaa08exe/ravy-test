export const cities={
 'navi-mumbai':{name:'Navi Mumbai',strap:'Kharghar · Nerul · Panvel',areas:['Kharghar','Kharghar · Sector 3','Kharghar · Sector 4','Kharghar · Sector 7','Kharghar · Sector 12','Kharghar · Sector 20','Kharghar · Sector 21','Kharghar · Sector 33','Kharghar Village','Nerul','Seawoods','CBD Belapur','Vashi','Sanpada','Kopar Khairane','Ghansoli','Airoli','New Panvel','Kamothe','Kalamboli','Ulwe']},
 'mumbai':{name:'Mumbai',strap:'Powai · Vile Parle · Churchgate',areas:['Powai','Vile Parle West','Vile Parle East','Churchgate','Fort','Matunga','Dadar','Bandra','Andheri East','Andheri West','Goregaon','Malad','Vidyavihar','Ghatkopar','Chembur','Bhandup']},
 'pune':{name:'Pune',strap:'Shivajinagar · Viman Nagar · Kothrud',areas:['Shivajinagar','Deccan Gymkhana','Viman Nagar','Kothrud','Aundh','Baner','Pashan','Wakad','Hinjawadi','Kharadi','Hadapsar','Koregaon Park','Swargate','Bibwewadi','Model Colony','Dhankawadi']},
 'bengaluru':{name:'Bengaluru',strap:'Koramangala · Jayanagar · Yelahanka',areas:['Koramangala','Jayanagar','JP Nagar','BTM Layout','HSR Layout','Electronic City','Bannerghatta Road','Hosur Road','Anekal','Whitefield','Marathahalli','Brookefield','Bellandur','Sarjapur Road','Indiranagar','CV Raman Nagar','K R Puram','Mahadevapura','Hebbal','Nagavara','Hennur','Thanisandra','Yelahanka','Vidyaranyapura','Rajajinagar','Malleswaram','Yeshwanthpur','Jalahalli','Peenya','Vijayanagar','Nagarbhavi','Kengeri','Uttarahalli','Rajarajeshwari Nagar','Basavanagudi','Banashankari','Bengaluru Urban']},
 'delhi':{name:'Delhi',strap:'North Campus · Dwarka · Hauz Khas',areas:['North Campus','South Campus','Dwarka','Hauz Khas','Rohini','Pitampura','Civil Lines','Janakpuri','Mayur Vihar','Okhla','Jamia Nagar','Shahdara','Lajpat Nagar','Karol Bagh','Connaught Place','Delhi Cantonment','Vasant Kunj','Narela']}
};
export const colleges=[
{id:'nmims',city:'navi-mumbai',name:'NMIMS Navi Mumbai',area:'Kharghar · Sector 33',address:'Near Pethpada Metro Station, Sector 33, Kharghar',url:'https://navimumbai.nmims.edu/contact-us/'},
{id:'acpce',city:'navi-mumbai',name:'A. C. Patil College of Engineering',area:'Kharghar · Sector 4',address:'Sector 4, near Kharghar railway station',url:'https://acpce.ac.in/contact-us/'},
{id:'bvdu',city:'navi-mumbai',name:'Bharati Vidyapeeth, Dept. of Engineering & Technology',area:'Kharghar · Sector 3',address:'Plot KC-1, Sector 3, Kharghar',url:'https://www.bvuniversity.edu.in/doemumbai/contact-us'},
{id:'itm',city:'navi-mumbai',name:'ITM Skills University',area:'Kharghar · Sector 4',address:'Plots 25 and 26, Institutional Area, Sector 4, Kharghar',url:'https://isu.ac.in/contactus/'},
{id:'dyp',city:'navi-mumbai',name:'DY Patil University, Navi Mumbai',area:'Nerul',address:'Sector 7, Nerul',url:'https://dypatil.edu/schools/telephone-directory'},
{id:'sies',city:'navi-mumbai',name:'SIES College of Arts, Science & Commerce',area:'Nerul',address:'Sector 5, Nerul',url:'https://www.siesascn.edu.in/contact-us'},
{id:'pillai',city:'navi-mumbai',name:'Pillai College of Arts, Commerce & Science',area:'New Panvel',address:'Sector 16, New Panvel',url:'https://mes.ac.in/about-us/campuses/panvel-campus/'},
{id:'nmims-mumbai',city:'mumbai',name:'NMIMS Mumbai',area:'Vile Parle West',address:'V. L. Mehta Road, Vile Parle West',url:'https://www.nmims.edu/contact'},
{id:'jaihind',city:'mumbai',name:'Jai Hind College',area:'Churchgate',address:'A Road, Churchgate',url:'https://www.jaihindcollege.com/contact-us/'},
{id:'iitb',city:'mumbai',name:'IIT Bombay',area:'Powai',address:'Powai, Mumbai',url:'https://www.iitb.ac.in/contact-us'},
{id:'coep',city:'pune',name:'COEP Technological University',area:'Shivajinagar',address:'Wellesley Road, Shivajinagar',url:'https://www.coeptech.ac.in/contact-us/'},
{id:'fergusson',city:'pune',name:'Fergusson College',area:'Deccan Gymkhana',address:'Fergusson College Road, Deccan Gymkhana',url:'https://fergusson.edu/?lang=en'},
{id:'symbiosis',city:'pune',name:'Symbiosis Centre for Management Studies',area:'Viman Nagar',address:'Survey No. 231, Viman Nagar',url:'https://scmspune.ac.in/contactus'},
{id:'mitwpu',city:'pune',name:'MIT World Peace University',area:'Kothrud',address:'Kothrud Campus, Pune',url:'https://mitwpu.edu.in/contact-us'}
];
export const listings=[
{
 id:'horizon-student-hostel-test-1',ref:'HSH-TEST-1',approved:true,isTest:true,kind:'Hostel (Test)',group:'housing',city:'navi-mumbai',area:'Kharghar · Sector 33',colleges:['nmims','itm','acpce'],
 title:'Horizon Student Hostel (Test Listing)',price:11500,availability:'available',image:'/hostel-horizon.jpg',gallery:['/hostel-horizon.jpg','/hostel-crestline.jpg'],updatedAt:'2026-12-18',
 summary:'Sample test hostel · Twin & triple sharing rooms with study desk, Wi-Fi and 3 daily meals.',
 address:'Plot 14, Sector 33, near Pethpada Metro Station, Kharghar, Navi Mumbai',
 callThroughRavyOnly:true,
 deposit:10000,
 roomTypes:['Single room','Twin sharing','Triple sharing'],
 foodInfo:'Breakfast, lunch and dinner included daily (veg & non-veg options).',
 gender:'Co-ed (separate floors)',
 amenityIds:['wifi','food_mess','study_area','laundry','drinking_water','housekeeping','security_24x7','cctv'],
 rates:[['Triple sharing',11500],['Twin sharing',14500],['Single room',21000]],
 terms:[['Listing type','Sample test hostel listing for preview & QA'],['Security deposit','₹10,000 refundable'],['Notice period','30 days'],['Availability','Request booking through RAVY']],
 rules:['Quiet hours from 11:00 p.m. to 6:30 a.m.','Visitors permitted in the common lounge during daytime hours.','Government photo ID required during check-in.'],
 amenities:[
  '3 daily meals (breakfast, lunch & dinner) included.',
  'High-speed Wi-Fi and dedicated study tables.',
  'Laundry service, RO drinking water and daily housekeeping.',
  'Biometric entry and 24/7 CCTV coverage.'
 ]
},
{
 id:'crestline-campus-hostel-test-2',ref:'CCH-TEST-2',approved:true,isTest:true,kind:'Hostel (Test)',group:'housing',city:'navi-mumbai',area:'Nerul',colleges:['dyp','sies'],
 title:'Crestline Campus Hostel (Test Listing)',price:9500,availability:'limited',image:'/hostel-crestline.jpg',gallery:['/hostel-crestline.jpg','/pg-smart-living.jpg'],updatedAt:'2026-12-18',
 summary:'Sample test hostel · AC & non-AC student beds near DY Patil & SIES with laundry and CCTV.',
 address:'Sector 7, near Nerul Railway Station, Nerul, Navi Mumbai',
 callThroughRavyOnly:true,
 deposit:9500,
 roomTypes:['Triple sharing (Non-AC)','Twin sharing (AC)','Single room (AC)'],
 foodInfo:'Optional tiffin / mess plan tie-up available on monthly subscription.',
 gender:'Boys & Girls wings',
 amenityIds:['ac','wifi','study_area','common_room','refrigerator','microwave','power_backup','cctv','security_24x7','food_mess'],
 rates:[['Triple sharing (Non-AC)',9500],['Twin sharing (AC)',13500],['Single room (AC)',19000]],
 terms:[['Listing type','Sample test hostel listing for preview & QA'],['Security deposit','One month’s rent'],['Notice period','30 days'],['Availability','Limited availability — request via RAVY']],
 rules:['Prior intimation required for overnight leave.','No smoking or pets inside residential floors.','Electricity billed as per sub-meter for AC rooms.'],
 amenities:[
  'Choice of AC and Non-AC furnished rooms.',
  'Optional tiffin / mess plan tie-up.',
  'Common study lounge, fridge and microwave.',
  'Power backup and 24/7 warden support.'
 ]
},
{
 id:'smart-living-pg-viman-nagar',ref:'SLP-PUNE',approved:true,kind:'PG',group:'housing',city:'pune',area:'Viman Nagar',colleges:['symbiosis'],
 title:'Smart Living PG',price:15000,availability:'ask',image:'/pg-smart-living.jpg',gallery:['/pg-smart-living.jpg','/hostel-horizon.jpg'],updatedAt:'2026-12-18',
 summary:'Single, double and triple sharing. Meals, gym, Wi-Fi and daily housekeeping.',
 address:'202/2B, Rajiv Nagar South, Viman Nagar, Pune, Maharashtra 411014',
 callThroughRavyOnly:true,
 deposit:15000,
 roomTypes:['Triple sharing','Double sharing','Single room'],
 foodInfo:'Breakfast & dinner Mon–Fri; breakfast, lunch & dinner Sat–Sun.',
 gender:'Confirm via RAVY',
 amenityIds:['wifi','food_mess','gym','laundry','washing_machine','housekeeping','hot_water','refrigerator','microwave','tv','cctv','common_room'],
 rates:[['Triple sharing',15000],['Double sharing',18000],['Single room',31000]],
 terms:[['Joining fee','₹1,000'],['Security deposit','One month’s rent'],['Booking amount','₹5,000; ask whether it is adjusted against rent or deposit'],['Notice period','30 days'],['Electricity','Charged separately'],['Availability','Confirm directly via RAVY']],
 rules:['Standard PG rules and guest timing apply — confirm via RAVY enquiry.','30-day written notice required prior to vacating.'],
 amenities:[
 'Meals: breakfast and dinner Monday–Friday; breakfast, lunch and dinner Saturday–Sunday.',
 'Fully equipped gym and indoor games.',
 'Unlimited laundry for listed room types; four-sharing is excluded. Common washing machine.',
 'Daily housekeeping and 100 Mbps Wi-Fi per floor.',
 '24/7 hot and cold water.',
 'Microwave and fridge on each floor.',
 'LED TV, shared gas stove, CCTV and a dining hall.'
 ]
}];
export const events=[
{id:'alkemy',city:'navi-mumbai',title:'ALKEMY 2027',kind:'College festival',college:'bvdu',area:'Kharghar · Sector 3',dateLabel:'18–23 Jan 2027',end:'2027-01-23T23:59:00+05:30',place:'Bharati Vidyapeeth DET, Kharghar',summary:'Student festival covering technology, sports and culture. Eligibility and fees depend on the activity.',url:'https://alkemy.org.in/events',source:'https://www.bvuniversity.edu.in/doemumbai/annual-fest-alkemy'},
{id:'techconnect',city:'mumbai',title:'IIT Bombay TechConnect',college:'iitb',kind:'Science & technology',area:'Powai',dateLabel:'16–18 Dec 2026',end:'2026-12-18T23:59:00+05:30',deadline:'2026-12-15T11:00:00+05:30',deadlineLabel:'Register by 15 Dec, 11 a.m. IST',place:'IIT Bombay, Powai',summary:'Free public research exhibition. The organizer requires an emailed pass and government ID.',url:'https://rnd.iitb.ac.in/techconnect/en/form/attendee-registration/',source:'https://rnd.iitb.ac.in/techconnect/en/'},
{id:'nerul-food',city:'navi-mumbai',title:'Navi Mumbai Food Festival',kind:'Local festival',area:'Nerul',dateLabel:'9–10 Jan 2027',end:'2027-01-10T23:59:00+05:30',place:'Tandel Grounds, Nerul',summary:'Food festival open to all ages. Check the organizer’s page for ticket prices.',url:'https://www.district.in/events/navi-mumbai-food-festival-nov14-2026-buy-tickets',source:'https://www.district.in/events/navi-mumbai-food-festival-nov14-2026-buy-tickets'},
{id:'brandstorm',city:'online',title:'L’Oréal Brandstorm 2027',kind:'Team competition',area:'Online',dateLabel:'India entry closes 13 Jan 2027',end:'2027-01-13T23:59:00+05:30',place:'Online · India',summary:'Free case competition for ages 18–30. Enter as a team of three.',url:'https://brandstorm.loreal.com',source:'https://api.unstop.com/competitions/loreal-brandstorm-2027-loreal-1806930'},
{id:'tata-quiz',city:'online',title:'Tata Crucible Campus Quiz',kind:'Business quiz',area:'Online',dateLabel:'Entry closes 23 Jan 2027',end:'2027-01-23T23:59:00+05:30',place:'Online qualifying round',summary:'Free solo quiz for eligible full-time higher-education students in India aged 18 or over.',url:'https://www.tatacrucible.com/campus-quiz/',source:'https://api.unstop.com/quiz/tata-crucible-campus-quiz-2026-tata-crucible-quiz-2026-2027-tata-group-1772214'},
{id:'moodi',city:'mumbai',title:'Mood Indigo 2026',kind:'College festival',college:'iitb',area:'Powai',dateLabel:'22–24 Dec 2026 (external visitors)',end:'2026-12-24T23:59:00+05:30',place:'IIT Bombay, Powai',summary:'IIT Bombay’s cultural festival. External visitor passes cover 22–24 December. Apply in advance through the organizer. Applying does not guarantee entry.',url:'https://my.moodi.org/passes/',source:'https://gymkhana.iitb.ac.in/instiapp/org/mood-indigo'},
{id:'stuffi',city:'pune',title:'Student Film Festival of India',kind:'Student film festival',college:'mitwpu',area:'Kothrud',dateLabel:'27–31 Jan 2027',end:'2027-01-31T23:59:00+05:30',place:'MIT World Peace University, Pune',summary:'A student film festival with screenings and conversations. Check the organizer’s site for entry and submission details.',url:'https://www.stuffi.in/',source:'https://www.stuffi.in/'},
{id:'piff',city:'pune',title:'Pune International Film Festival',kind:'Film festival',dateLabel:'14–21 Jan 2027',end:'2027-01-21T23:59:00+05:30',place:'Pune · Check festival venue updates',summary:'The Pune Film Foundation’s film festival. Check the organizer’s website for screening venues and pass details.',url:'https://www.piffindia.com/',source:'https://www.piffindia.com/pdf/2026/rules-regulation.pdf#page=1'}
];
