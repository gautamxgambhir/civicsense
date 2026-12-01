-- =====================================================================
-- CivicSense DEMO DATA, part 2: North India and more of the South
--
-- Load AFTER demo_seed.sql. Adds 32 fictional citizens and 26 fictional
-- reports in Punjab, Chandigarh, Haryana, Uttar Pradesh, Delhi, Kerala,
-- Andhra Pradesh, Tamil Nadu, Karnataka and West Bengal, with supports,
-- comments and reporter-recorded status updates.
--
-- Same rules as part 1: people, reports, comments and complaint
-- references are made up; places and civic bodies are real. Cities with
-- no civic body in the CivicSense registry route to CPGRAMS, exactly as
-- the app would. Accounts use demo.civicsense.test and cannot sign in.
--
-- Remove everything (both parts) with supabase/seed/demo_cleanup.sql.
-- Run as the postgres role. Not idempotent: refuses to run twice.
-- =====================================================================

do $$ begin
  if not exists (select 1 from auth.users where email = 'amit_desai@demo.civicsense.test') then
    raise exception 'Load demo_seed.sql first.';
  end if;
  if exists (select 1 from auth.users where email = 'gurpreet_kaur@demo.civicsense.test') then
    raise exception 'Demo data part 2 is already loaded.';
  end if;
end $$;

select setseed(0.1947);

-- ---------------------------------------------------------------- users
create temp table d2_users (
  uid uuid primary key default gen_random_uuid(),
  username text unique, display_name text, city text, state text, joined_days int, bio text
);

insert into d2_users (username, display_name, city, state, joined_days, bio) values
 ('gurpreet_kaur','Gurpreet Kaur','Ludhiana','Punjab',131,'Sarabha Nagar.'),
 ('harjeet_singh','Harjeet Singh','Ludhiana','Punjab',96,''),
 ('jaspreet_grewal','Jaspreet Grewal','Ludhiana','Punjab',58,''),
 ('manpreet_sandhu','Manpreet Sandhu','Amritsar','Punjab',112,'Ranjit Avenue.'),
 ('harpreet_dhillon','Harpreet Dhillon','Amritsar','Punjab',54,''),
 ('simran_gill','Simran Gill','Jalandhar','Punjab',84,'Model Town.'),
 ('rajiv_bansal','Rajiv Bansal','Chandigarh','Chandigarh',170,'Sector 22. Morning walker.'),
 ('ankit_yadav','Ankit Yadav','Gurugram','Haryana',140,'Sector 43. Works on Golf Course Road.'),
 ('neha_kataria','Neha Kataria','Gurugram','Haryana',66,'Sohna Road.'),
 ('pooja_rathi','Pooja Rathi','Faridabad','Haryana',103,'NIT Faridabad.'),
 ('sunil_sharma','Sunil Sharma','Faridabad','Haryana',73,''),
 ('deepak_hooda','Deepak Hooda','Rohtak','Haryana',77,''),
 ('shivam_tiwari','Shivam Tiwari','Lucknow','Uttar Pradesh',121,'Indira Nagar.'),
 ('anjali_srivastava','Anjali Srivastava','Lucknow','Uttar Pradesh',92,'Gomti Nagar.'),
 ('mohd_arif','Mohd Arif','Lucknow','Uttar Pradesh',62,'Aminabad.'),
 ('rohit_mishra','Rohit Mishra','Noida','Uttar Pradesh',155,'Sector 15. Metro commuter.'),
 ('kunal_verma','Kunal Verma','Noida','Uttar Pradesh',48,'Sector 62.'),
 ('priya_chaudhary','Priya Chaudhary','Ghaziabad','Uttar Pradesh',109,'Indirapuram.'),
 ('amit_pandey','Amit Pandey','Kanpur','Uttar Pradesh',88,''),
 ('saurabh_dubey','Saurabh Dubey','Varanasi','Uttar Pradesh',135,'Lanka.'),
 ('bhavna_tripathi','Bhavna Tripathi','Varanasi','Uttar Pradesh',57,''),
 ('neha_saxena','Neha Saxena','Agra','Uttar Pradesh',71,''),
 ('anoop_thomas','Anoop Thomas','Kochi','Kerala',118,'Kakkanad.'),
 ('lakshmi_menon','Lakshmi Menon','Kochi','Kerala',60,''),
 ('reshma_nair','Reshma Nair','Thiruvananthapuram','Kerala',95,''),
 ('ramesh_babu','Ramesh Babu','Visakhapatnam','Andhra Pradesh',127,'Dwaraka Nagar.'),
 ('kavitha_ramesh','Kavitha Ramesh','Coimbatore','Tamil Nadu',100,'Peelamedu.'),
 ('venkatesh_iyer','Venkatesh Iyer','Coimbatore','Tamil Nadu',90,''),
 ('manjunath_gowda','Manjunath Gowda','Mysuru','Karnataka',146,'Kuvempunagar.'),
 ('aman_khurana','Aman Khurana','Delhi','Delhi',83,'Dwarka Sector 6.'),
 ('shalini_kapoor','Shalini Kapoor','New Delhi','Delhi',129,'Malviya Nagar.'),
 ('rupa_mukherjee','Rupa Mukherjee','Kolkata','West Bengal',104,'Salt Lake.');

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       username || '@demo.civicsense.test', '', now() - make_interval(days => joined_days),
       '', '', '', '',
       '{"provider":"email","providers":["email"],"civicsense_demo":true}'::jsonb,
       jsonb_build_object('username', username, 'display_name', display_name, 'home_city', city, 'home_state', state),
       now() - make_interval(days => joined_days), now() - make_interval(days => joined_days)
from d2_users;

update public.profiles p set created_at = now() - make_interval(days => u.joined_days), bio = u.bio
from d2_users u where p.id = u.uid;

-- Everyone in the demo (parts 1 and 2), for supports and comments
create temp table d2_all as
select p.id as uid, p.username, coalesce(p.home_city, '') as city, coalesce(p.home_state, '') as state
from public.profiles p join auth.users au on au.id = p.id
where au.email like '%@demo.civicsense.test' and au.raw_app_meta_data->>'civicsense_demo' = 'true';

-- -------------------------------------------------------------- reports
create temp table d2_reports (
  rid uuid primary key default gen_random_uuid(),
  k text unique, reporter text, anon boolean, days_ago numeric,
  title text, description text, cat text, subcat text, sev public.report_severity, urg public.report_urgency,
  lat double precision, lng double precision, address text, landmark text, locality text, ward text,
  city text, district text, state text, pincode text,
  auth_slug text, dept text, supports int,
  sub_state public.submission_state, ref text, ref_days_ago numeric,
  created_at timestamptz
);

insert into d2_reports (k, reporter, anon, days_ago, title, description, cat, subcat, sev, urg, lat, lng, address, landmark, locality, ward, city, district, state, pincode, auth_slug, dept, supports, sub_state, ref, ref_days_ago) values
-- Punjab and Chandigarh
('ludhiana_ferozepur','gurpreet_kaur',false,6,'Deep potholes on Ferozepur Road service lane near Bhai Bala Chowk',
 'The service lane of Ferozepur Road just before Bhai Bala Chowk has a row of deep potholes. After the last rain they are full of water and you cannot see how deep they are. Two-wheelers and school vans slow down to a crawl and the traffic backs up to the flyover ramp.',
 'pothole','pothole_cluster','high','urgent',30.90330,75.82250,'Ferozepur Road service lane','Before Bhai Bala Chowk, towards the flyover ramp','Bhai Bala Chowk',null,'Ludhiana','Ludhiana','Punjab','141001','cpgrams','Public Grievances',16,'manual_verification_required','GOVPB/E/2026/0031874',5.8),
('ludhiana_bypass','harjeet_singh',false,9,'Garbage heap at Jalandhar Bypass chowk not lifted for a week',
 'Garbage has been dumped on the open patch next to the Jalandhar Bypass chowk for over a week. The heap is now spilling onto the road and stray cattle are spreading it further. The smell reaches the bus queue on the other side.',
 'waste','illegal_dumping','medium','soon',30.93690,75.84360,'Jalandhar Bypass Chowk, GT Road','Open patch next to the bus queue','Jalandhar Bypass',null,'Ludhiana','Ludhiana','Punjab','141008','cpgrams','Public Grievances',9,'redirected',null,8.5),
('amritsar_majitha','manpreet_sandhu',false,4,'Streetlights not working on Majitha Road near Guru Nanak Dev Hospital',
 'Most streetlights on Majitha Road between the hospital gate and the medical college turn are off. Families of patients cross this road late at night to reach the dhabas and chemists, and the stretch is completely dark.',
 'streetlight','light_off','medium','soon',31.64350,74.87800,'Majitha Road','Between Guru Nanak Dev Hospital gate and the medical college turn','Majitha Road',null,'Amritsar','Amritsar','Punjab','143001','cpgrams','Public Grievances',8,'awaiting_user_submission',null,null),
('jalandhar_modeltown','simran_gill',false,11,'Sewage overflowing from a manhole on Model Town market road',
 'Sewage has been overflowing from the manhole at the corner of the Model Town market road for over a week. Shoppers have to step through dirty water and the shopkeepers have put bricks on the road to cross.',
 'drainage','sewage_overflow','high','urgent',31.30880,75.58670,'Model Town Market Road','At the corner near the bank ATM','Model Town',null,'Jalandhar','Jalandhar','Punjab','144003','cpgrams','Public Grievances',12,'manual_verification_required','GOVPB/E/2026/0030412',10.6),
('chandigarh_tribune','rajiv_bansal',false,2,'Waterlogging at Tribune Chowk after every heavy shower',
 'Every heavy shower leaves Tribune Chowk under water for hours, especially on the Zirakpur side. Cars stall in the middle of the junction and two-wheelers get pushed onto the cycle track. The road gullies here look blocked with silt.',
 'flooding',null,'high','urgent',30.70550,76.80120,'Tribune Chowk','Zirakpur-side approach to the junction','Sector 29',null,'Chandigarh','Chandigarh','Chandigarh','160030','cpgrams','Public Grievances',17,'awaiting_user_submission',null,null),
-- Haryana
('gurugram_golfcourse','ankit_yadav',false,3,'Golf Course Road service lane flooded near Sector 42-43 Rapid Metro',
 'After an hour of rain the service lane below the Sector 42-43 Rapid Metro station turns into a pond. Office cabs and autos get stuck and people coming down from the metro have nowhere dry to walk. The drain next to the metro pillar is choked.',
 'flooding',null,'high','urgent',28.45740,77.09650,'Golf Course Road service lane','Below Sector 42-43 Rapid Metro station','Sector 43',null,'Gurugram','Gurugram','Haryana','122002','cpgrams','Public Grievances',22,'awaiting_user_submission',null,null),
('gurugram_sohna','neha_kataria',false,10,'Potholes on Sohna Road between Subhash Chowk and Vatika Chowk',
 'Both carriageways of Sohna Road between Subhash Chowk and Vatika Chowk have a series of potholes. Traffic slows down at each one and the stretch takes forty minutes at peak hours. Cars have damaged tyres here.',
 'pothole','pothole_cluster','high','urgent',28.42000,77.04000,'Sohna Road','Between Subhash Chowk and Vatika Chowk','Sohna Road',null,'Gurugram','Gurugram','Haryana','122018','cpgrams','Public Grievances',19,'manual_verification_required','GOVHY/E/2026/0027315',9.4),
('faridabad_neelam','pooja_rathi',false,14,'Broken road surface on the Neelam Chowk flyover approach',
 'The approach road to the Neelam Chowk flyover has broken up into loose gravel and potholes over about fifty metres. Buses and trucks slow down suddenly and the dust is bad for shops on both sides.',
 'road_damage','road_surface','high','soon',28.38900,77.30790,'Neelam Chowk','Approach road to the flyover, NIT side','NIT Faridabad',null,'Faridabad','Faridabad','Haryana','121001','cpgrams','Public Grievances',11,'manual_verification_required','GOVHY/E/2026/0026198',13.5),
('rohtak_busstand','deepak_hooda',false,5,'Garbage piled outside the old bus stand on Delhi Road',
 'Garbage bags and food waste are piled on the footpath outside the old bus stand. It has not been cleared for five days and passengers waiting for buses have to stand on the road.',
 'waste','uncollected','medium','soon',28.89600,76.60900,'Delhi Road','Outside the old bus stand gate','Old Bus Stand',null,'Rohtak','Rohtak','Haryana','124001','cpgrams','Public Grievances',6,'awaiting_user_submission',null,null),
-- Uttar Pradesh
('lucknow_faizabad','shivam_tiwari',false,7,'Potholes on Faizabad Road near Matiyari Chauraha',
 'There are several deep potholes on Faizabad Road just before Matiyari Chauraha, on the side going towards the city. The one near the petrol pump is big enough to damage a car. E-rickshaws tilt dangerously when they go through it.',
 'pothole','pothole_cluster','high','urgent',26.87810,81.01950,'Faizabad Road','Before Matiyari Chauraha, near the petrol pump','Matiyari',null,'Lucknow','Lucknow','Uttar Pradesh','226028','cpgrams','Public Grievances',15,'manual_verification_required','GOVUP/E/2026/0045219',6.8),
('lucknow_gomtinagar','anjali_srivastava',true,3,'Streetlights off on Vibhuti Khand road, Gomti Nagar',
 'Five streetlights in a row on the Vibhuti Khand road towards the hockey stadium have been off for over a week. Many people walk back from offices here after 8 pm and the stretch is dark.',
 'streetlight','light_off','medium','soon',26.86500,81.00700,'Vibhuti Khand','On the road towards the hockey stadium','Gomti Nagar',null,'Lucknow','Lucknow','Uttar Pradesh','226010','cpgrams','Public Grievances',9,'awaiting_user_submission',null,null),
('noida_sector18','rohit_mishra',false,1.2,'Knee-deep water outside Sector 18 metro station after the rain',
 'Water collected outside gate 2 of the Sector 18 metro station within half an hour of the rain and is still standing. People are wading through it to reach the station and the auto stand. The drain grilles are covered with plastic.',
 'flooding',null,'high','urgent',28.57080,77.32610,'Sector 18','Outside gate 2 of Noida Sector 18 metro station','Sector 18',null,'Noida','Gautam Buddh Nagar','Uttar Pradesh','201301','cpgrams','Public Grievances',24,'awaiting_user_submission',null,null),
('noida_sector62','kunal_verma',false,8,'Craters on the Sector 62 road towards the NH-9 link',
 'The road from the Sector 62 roundabout towards the NH-9 link has several large craters. Office cabs avoid it and the traffic shifts to the wrong side of the road. It gets worse every time it rains.',
 'pothole','pothole_cluster','high','urgent',28.62800,77.36500,'Sector 62 main road','From the Sector 62 roundabout towards the NH-9 link','Sector 62',null,'Noida','Gautam Buddh Nagar','Uttar Pradesh','201309','cpgrams','Public Grievances',16,'manual_verification_required','GOVUP/E/2026/0044837',7.6),
('ghaziabad_indirapuram','priya_chaudhary',false,0.6,'Open manhole without a cover on Shakti Khand road, Indirapuram',
 'The manhole on the Shakti Khand 2 road has no cover since this morning. It is right next to the school bus stop and there is no barricade. Someone could fall in after dark.',
 'road_damage','manhole_cover','critical','urgent',28.63700,77.36900,'Shakti Khand 2 road','Next to the school bus stop','Indirapuram',null,'Ghaziabad','Ghaziabad','Uttar Pradesh','201014','cpgrams','Public Grievances',13,'awaiting_user_submission',null,null),
('kanpur_kidwai','amit_pandey',false,6,'Garbage not lifted near Kidwai Nagar crossing for five days',
 'The garbage point near the Kidwai Nagar crossing has not been cleared for five days. Waste is spread across half the road and the smell reaches the houses nearby.',
 'waste','uncollected','medium','soon',26.43700,80.32900,'Kidwai Nagar','Near the crossing, next to the dairy','Kidwai Nagar',null,'Kanpur','Kanpur Nagar','Uttar Pradesh','208011','cpgrams','Public Grievances',7,'awaiting_user_submission',null,null),
('varanasi_durgakund','saurabh_dubey',false,4,'Drinking water pipeline leaking on Durgakund Road',
 'Clean water is gushing out of a broken pipe joint on Durgakund Road and flowing along the road towards the crossing. It has been like this since Monday. Houses on the lane behind are getting very low pressure.',
 'water_leakage','pipeline_burst','high','urgent',25.29000,82.99900,'Durgakund Road','Near the Durgakund crossing','Durgakund',null,'Varanasi','Varanasi','Uttar Pradesh','221005','cpgrams','Public Grievances',10,'redirected',null,3.9),
('agra_fatehabad','neha_saxena',false,12,'Pothole on Fatehabad Road near the Taj East Gate turn',
 'A wide pothole has opened up on Fatehabad Road just before the turn for the Taj Mahal East Gate. Tourist buses and autos hit it all day. At night it is hard to see.',
 'pothole','pothole_single','medium','soon',27.16400,78.05200,'Fatehabad Road','Before the Taj East Gate turn','Taj Ganj',null,'Agra','Agra','Uttar Pradesh','282001','cpgrams','Public Grievances',8,'awaiting_user_submission',null,null),
-- Delhi
('dwarkamor','aman_khurana',false,2,'Road caved in over the drain near Dwarka Mor metro, now full of rubbish',
 'A section of the road over the drain near Dwarka Mor metro station has caved in, leaving a deep hole at the edge of the carriageway. People have started throwing rubbish into it. There is no barricade and it is right where e-rickshaws stop.',
 'road_damage','road_surface','high','urgent',28.61920,77.03290,'Najafgarh Road, Dwarka Mor','Near Dwarka Mor metro station, e-rickshaw stand','Dwarka Mor',null,'Delhi','South West Delhi','Delhi','110059','mcd','Engineering (Roads)',18,'awaiting_user_submission',null,null),
('malviyanagar','shalini_kapoor',false,8,'Potholes on Malviya Nagar main road near Shivalik crossing',
 'The main road from Malviya Nagar market to the Shivalik crossing has a string of potholes after the recent digging. Buses and autos bunch up near each one and the evening traffic now backs up to the market.',
 'pothole','pothole_cluster','medium','soon',28.53300,77.20700,'Malviya Nagar main road','Between the market and Shivalik crossing','Malviya Nagar',null,'New Delhi','South Delhi','Delhi','110017','mcd','Engineering (Roads)',12,'manual_verification_required','MCD311-6631087',7.4),
-- Kolkata (Bidhannagar is a separate municipal corporation, not in the registry)
('kaikhali','rupa_mukherjee',false,1.5,'Rain-filled potholes on the VIP Road service lane at Kaikhali',
 'The service lane along VIP Road at Kaikhali is full of potholes that fill up with every shower. Cars to and from the airport crawl through this stretch and buses splash water onto people waiting at the stop.',
 'pothole','pothole_cluster','high','urgent',22.63440,88.43470,'VIP Road service lane, Kaikhali','Near the Kaikhali bus stop, airport side','Kaikhali',null,'Bidhannagar','North 24 Parganas','West Bengal','700052','cpgrams','Public Grievances',14,'awaiting_user_submission',null,null),
-- South
('kochi_kakkanad','anoop_thomas',false,9,'Potholed link road from Chittethukara to the Seaport-Airport Road',
 'The link road from Chittethukara to the Seaport-Airport Road is full of potholes that stay filled with water for days. Autos charge extra to come in and two-wheelers keep to the muddy edge. It has been like this through the monsoon.',
 'pothole','pothole_cluster','medium','soon',10.00400,76.35300,'Chittethukara link road','From Chittethukara junction towards the Seaport-Airport Road','Kakkanad',null,'Kochi','Ernakulam','Kerala','682037','cpgrams','Public Grievances',11,'redirected',null,8.2),
('tvm_vellayambalam','reshma_nair',false,6,'Streetlights off on the Vellayambalam to Sasthamangalam road',
 'Several streetlights on the stretch from Vellayambalam towards Sasthamangalam have been off for a week. The footpath is narrow and people walking back from the bus stop use the road in the dark.',
 'streetlight','light_off','medium','soon',8.51000,76.96200,'Vellayambalam - Sasthamangalam road','Past the Vellayambalam junction','Vellayambalam',null,'Thiruvananthapuram','Thiruvananthapuram','Kerala','695010','cpgrams','Public Grievances',5,'awaiting_user_submission',null,null),
('vizag_dwarakanagar','ramesh_babu',false,3,'Drain overflowing onto Dwaraka Nagar main road',
 'The roadside drain on Dwaraka Nagar main road is blocked and overflowing near the bank junction. Dirty water is spreading across the road and into the shop entrances.',
 'drainage','blocked_drain','high','soon',17.72900,83.30500,'Dwaraka Nagar main road','Near the bank junction','Dwaraka Nagar',null,'Visakhapatnam','Visakhapatnam','Andhra Pradesh','530016','cpgrams','Public Grievances',9,'awaiting_user_submission',null,null),
('coimbatore_avinashi','kavitha_ramesh',false,5,'Potholes on the Avinashi Road service lane near Lakshmi Mills',
 'The service lane of Avinashi Road near the Lakshmi Mills junction has a cluster of potholes. Two-wheelers swerve into the main carriageway to avoid them and buses stop in the middle of the road.',
 'pothole','pothole_cluster','high','urgent',11.00800,76.98600,'Avinashi Road service lane','Near Lakshmi Mills junction','Pappanaickenpalayam',null,'Coimbatore','Coimbatore','Tamil Nadu','641037','cpgrams','Public Grievances',12,'manual_verification_required','GOVTN/E/2026/0019977',4.5),
('mysuru_kukkarahalli','manjunath_gowda',false,13,'Garbage dumped along the Kukkarahalli lake walking path',
 'Plastic and food waste is being dumped along the walking path on the university side of Kukkarahalli lake. Morning walkers have complained and some of it is going into the water.',
 'waste','illegal_dumping','medium','soon',12.31350,76.63000,'Kukkarahalli lake walking path','University side of the lake','Kukkarahalli',null,'Mysuru','Mysuru','Karnataka','570005','cpgrams','Public Grievances',10,'redirected',null,12.4);

update d2_reports set created_at = now() - make_interval(secs => (days_ago * 86400)::int);

insert into public.reports (id, reporter_id, is_anonymous, title, description, category_slug, subcategory_slug,
  severity, urgency, latitude, longitude, location_source, location_accuracy_m, address, landmark, locality, ward,
  city, district, state, pincode, authority_id, authority_department_id, routing_confidence, routing_explanation,
  status, status_changed_at, sla_due_at, created_at, updated_at)
select r.rid, u.uid, r.anon, r.title, r.description, r.cat, r.subcat, r.sev, r.urg, r.lat, r.lng,
       case when random() < 0.7 then 'gps' else 'search' end, case when random() < 0.7 then 8 + (random() * 25)::int end,
       r.address, r.landmark, r.locality, r.ward, r.city, r.district, r.state, r.pincode,
       a.id, d.id,
       case r.auth_slug when 'cpgrams' then 0.3 when 'nhai' then 0.75 else 0.9 end,
       case r.auth_slug
         when 'cpgrams' then format('No civic body for %s, %s is registered in CivicSense yet, so the national grievance portal is suggested.', r.city, r.state)
         when 'nhai' then 'The location appears to be on a National Highway, which is maintained by NHAI.'
         else format('%s (%s) handles %s issues in %s, %s.', a.short_name, d.name, replace(r.cat, '_', ' '), r.city, r.state) end,
       'submitted', r.created_at, r.created_at + make_interval(days => c.sla_days), r.created_at, r.created_at
from d2_reports r
join d2_users u on u.username = r.reporter
join public.authorities a on a.slug = r.auth_slug
join public.authority_departments d on d.authority_id = a.id and d.name = r.dept
join public.categories c on c.slug = r.cat
order by r.created_at;

do $$ begin
  if (select count(*) from public.reports where id in (select rid from d2_reports)) <> (select count(*) from d2_reports) then
    raise exception 'Some demo reports did not match an authority/department/category';
  end if;
end $$;

insert into public.report_status_history (report_id, from_status, to_status, changed_by, actor_role, created_at)
select r.rid, null, 'submitted', case when r.anon then null else u.uid end, 'citizen', r.created_at
from d2_reports r join d2_users u on u.username = r.reporter;

-- ----------------------------------------------------------- submissions
insert into public.report_authority_submissions (report_id, authority_id, integration_id, method, state,
  complaint_text, official_url, external_reference, attempted_at, submitted_at, created_at, updated_at)
select r.rid, a.id, i.id, 'web_portal',
       r.sub_state,
       format(E'Subject: %s — %s\n\nTo: %s, %s\n\nIssue: %s\n\nLocation: %s\nNearest landmark: %s\nGPS: %s, %s (https://www.openstreetmap.org/?mlat=%s&mlon=%s#map=18/%s/%s)\nSeverity (as assessed by the reporter): %s\nReported on: %s\nReport: http://localhost:3000/issues/%s\nCivicSense reference: %s',
         c.name, r.title, a.name, d.name, r.description,
         concat_ws(', ', r.address, r.locality, r.city, r.state, r.pincode), r.landmark,
         to_char(r.lat, 'FM990.000000'), to_char(r.lng, 'FM990.000000'),
         to_char(r.lat, 'FM990.000000'), to_char(r.lng, 'FM990.000000'), to_char(r.lat, 'FM990.000000'), to_char(r.lng, 'FM990.000000'),
         initcap(r.sev::text), to_char(r.created_at, 'FMDD FMMonth YYYY'), r.rid, rep.public_code),
       coalesce(i.official_url, a.website_url),
       r.ref,
       case when r.sub_state <> 'awaiting_user_submission' then now() - make_interval(secs => ((r.ref_days_ago + 0.01) * 86400)::int) end,
       case when r.ref is not null then now() - make_interval(secs => (r.ref_days_ago * 86400)::int) end,
       r.created_at + interval '2 seconds', r.created_at + interval '2 seconds'
from d2_reports r
join public.reports rep on rep.id = r.rid
join public.authorities a on a.slug = r.auth_slug
join public.authority_departments d on d.authority_id = a.id and d.name = r.dept
join public.categories c on c.slug = r.cat
left join public.authority_integrations i on i.authority_id = a.id and i.adapter_key = 'web_portal';

-- ------------------------------------------- reporter-recorded status updates
create temp table d2_events (k text, days_ago numeric, to_status public.report_status, note text);
insert into d2_events values
 ('ludhiana_ferozepur',5.5,'acknowledged','Filed on CPGRAMS. It was forwarded to the Punjab government and marked to the Municipal Corporation Ludhiana, B&R branch.'),
 ('ludhiana_bypass',8,'acknowledged','Called the corporation''s sanitation helpline. The zone sanitary inspector noted the spot.'),
 ('ludhiana_bypass',5,'in_progress','Two tippers lifted part of the heap this morning. The rest is still there.'),
 ('jalandhar_modeltown',10,'acknowledged','Filed on CPGRAMS and forwarded to the Municipal Corporation Jalandhar.'),
 ('jalandhar_modeltown',6,'in_progress','Sewer men came with a rodding machine and cleared the line near the market.'),
 ('jalandhar_modeltown',3,'resolved','No overflow for three days now. The road is dry.'),
 ('jalandhar_modeltown',2,'verified',null),
 ('gurugram_sohna',9,'acknowledged','Filed on CPGRAMS. It was forwarded to the Haryana government and assigned to the Municipal Corporation Gurugram.'),
 ('gurugram_sohna',4,'in_progress','Patchwork started on the Vatika Chowk side at night.'),
 ('faridabad_neelam',13,'acknowledged','Filed on CPGRAMS. Status shows it was forwarded to the Municipal Corporation Faridabad.'),
 ('lucknow_faizabad',6.5,'acknowledged','Filed on CPGRAMS. It was forwarded to the UP government and assigned to Lucknow Nagar Nigam, Zone 3.'),
 ('noida_sector62',7,'acknowledged','Filed on CPGRAMS. Status shows it was forwarded to the Noida Authority.'),
 ('varanasi_durgakund',3.8,'acknowledged','Called the Jal Kal helpline. They registered the complaint and said a team would come.'),
 ('varanasi_durgakund',3,'in_progress','Road dug up around the leak. Supply to the lane was shut for the repair.'),
 ('varanasi_durgakund',1.5,'resolved','Joint repaired and the road filled back. No water on the road now.'),
 ('malviyanagar',7,'acknowledged','Registered on the MCD 311 app. It shows as forwarded to Engineering, South Zone.'),
 ('malviyanagar',2,'in_progress','Barricades up and one stretch near the market patched.'),
 ('coimbatore_avinashi',4,'acknowledged','Filed on CPGRAMS and forwarded to the Coimbatore City Municipal Corporation.'),
 ('kochi_kakkanad',8,'acknowledged','Raised it at the municipal office. The engineer said the road is in the next resurfacing list.'),
 ('mysuru_kukkarahalli',12,'acknowledged','Called the city corporation helpline. The ward health inspector visited the spot.'),
 ('mysuru_kukkarahalli',9,'in_progress','Waste cleared and boards put up near the path asking people not to dump.'),
 ('mysuru_kukkarahalli',6,'resolved','The path has been clean since the weekend.'),
 ('mysuru_kukkarahalli',5,'verified',null);

do $$
declare
  e record;
  v_from public.report_status;
  v_at timestamptz;
begin
  for e in
    select ev.*, r.rid, case when r.anon then null else u.uid end as uid
    from d2_events ev join d2_reports r on r.k = ev.k join d2_users u on u.username = r.reporter
    order by ev.days_ago desc
  loop
    v_at := now() - make_interval(secs => (e.days_ago * 86400)::int);
    select status into v_from from public.reports where id = e.rid;
    if not public.is_valid_status_transition(v_from, e.to_status) then
      raise exception 'Invalid demo transition % -> % for %', v_from, e.to_status, e.k;
    end if;
    update public.reports set
      status = e.to_status,
      status_changed_at = v_at,
      acknowledged_at = case when e.to_status = 'acknowledged' and acknowledged_at is null then v_at else acknowledged_at end,
      in_progress_at  = case when e.to_status = 'in_progress' and in_progress_at is null then v_at else in_progress_at end,
      resolved_at     = case when e.to_status = 'resolved' then v_at else resolved_at end,
      verified_at     = case when e.to_status = 'verified' then v_at else verified_at end
    where id = e.rid;
    insert into public.report_status_history (report_id, from_status, to_status, changed_by, actor_role, source, note, created_at)
    values (e.rid, v_from, e.to_status, e.uid, 'citizen', 'civicsense',
            case when e.to_status = 'verified' then 'Reporter confirmed the fix'
                 else 'Reported by the reporter from the official channel: ' || e.note end, v_at);
    if e.to_status = 'resolved' then
      insert into public.report_updates (report_id, author_id, kind, body, created_at)
      values (e.rid, e.uid, 'resolution', e.note, v_at);
    elsif e.to_status = 'verified' then
      insert into public.report_verifications (report_id, user_id, verdict, created_at)
      values (e.rid, e.uid, 'confirmed', v_at);
    end if;
  end loop;
end $$;

-- --------------------------------------------- supports, follows, saves
-- Same-city people first, then same-state, then anyone; timestamps skewed recent
insert into public.report_supports (report_id, user_id, created_at)
select r.rid, pick.uid,
       r.created_at + (now() - r.created_at) * (0.05 + 0.93 * power(random(), 0.55))
from d2_reports r
cross join lateral (
  select a.uid from d2_all a
  where a.username <> r.reporter
  order by (a.city = r.city) desc, (a.state = r.state) desc, md5(a.username || r.k)
  limit r.supports
) pick;

insert into public.report_follows (report_id, user_id, created_at)
select s.report_id, s.user_id, s.created_at
from public.report_supports s join d2_reports r on r.rid = s.report_id
where random() < 0.35;

insert into public.saved_reports (report_id, user_id, created_at)
select s.report_id, s.user_id, s.created_at
from public.report_supports s join d2_reports r on r.rid = s.report_id
where random() < 0.12;

insert into public.report_verifications (report_id, user_id, verdict, created_at)
select s.report_id, s.user_id, 'confirmed', greatest(s.created_at, rep.verified_at) + interval '3 hours'
from public.report_supports s
join public.reports rep on rep.id = s.report_id and rep.status = 'verified'
join d2_reports r on r.rid = rep.id
join d2_all a on a.uid = s.user_id and a.city = r.city
where greatest(s.created_at, rep.verified_at) + interval '3 hours' < now()
on conflict do nothing;

update public.reports rep set
  verify_confirm_count = (select count(*) from public.report_verifications v where v.report_id = rep.id and v.verdict = 'confirmed')
where rep.id in (select rid from d2_reports);

-- ------------------------------------------------------------- comments
create temp table d2_comments (
  cid uuid primary key default gen_random_uuid(),
  k text, n int, parent_n int, author text, hours_after numeric, body text
);
insert into d2_comments (k, n, parent_n, author, hours_after, body) values
 ('ludhiana_ferozepur',1,null,'harjeet_singh',6,'The Bhai Bala Chowk end is the worst. Saw a scooter rider fall here on Sunday.'),
 ('ludhiana_ferozepur',2,null,'jaspreet_grewal',20,'Supported. School vans use this lane every morning.'),
 ('ludhiana_bypass',1,null,'gurpreet_kaur',10,'Stray cattle have spread it all over the road now.'),
 ('amritsar_majitha',1,null,'harpreet_dhillon',5,'Patients'' families cross here at night to get food and medicines. It is pitch dark.'),
 ('jalandhar_modeltown',1,null,'manpreet_sandhu',30,'Same thing happened here last monsoon. The line needs proper desilting.'),
 ('jalandhar_modeltown',2,null,'simran_gill',200,'Cleared now. Thanks to everyone who supported.'),
 ('chandigarh_tribune',1,null,'gurpreet_kaur',6,'My car stalled in the water here last night. Took an hour to get it towed.'),
 ('gurugram_golfcourse',1,null,'neha_kataria',3,'Same story every monsoon. The drain next to the metro pillar is choked.'),
 ('gurugram_golfcourse',2,null,'gaurav_chauhan',8,'Cabs refuse to come in from this side when it rains.'),
 ('gurugram_sohna',1,null,'ankit_yadav',12,'Took forty minutes from Subhash Chowk to Vatika Chowk yesterday. Everyone slows down for these.'),
 ('gurugram_sohna',2,1,'neha_kataria',150,'Patch done near Vatika Chowk. The Subhash Chowk side is still pending.'),
 ('faridabad_neelam',1,null,'sunil_sharma',15,'Buses crawl here at peak hours. Supported.'),
 ('lucknow_faizabad',1,null,'mohd_arif',9,'The one near the petrol pump is deep enough to break an axle.'),
 ('lucknow_faizabad',2,null,'anjali_srivastava',30,'Supported. Please add the complaint number here once you have it.'),
 ('lucknow_faizabad',3,2,'shivam_tiwari',40,'Done, it is on the timeline now.'),
 ('lucknow_gomtinagar',1,null,'shivam_tiwari',10,'Same on the road behind the stadium.'),
 ('noida_sector18',1,null,'kunal_verma',2,'Water was knee-deep at gate 2 this morning. People were wading to the metro.'),
 ('noida_sector18',2,null,'priya_chaudhary',5,'Supported. The drain grilles are covered with plastic.'),
 ('noida_sector62',1,null,'rohit_mishra',10,'Office cabs take the long way round now to avoid this stretch.'),
 ('ghaziabad_indirapuram',1,null,'rohit_mishra',3,'Please put something in it as a warning until it is covered.'),
 ('varanasi_durgakund',1,null,'bhavna_tripathi',6,'Clean water has been wasting on this road since Monday.'),
 ('varanasi_durgakund',2,1,'saurabh_dubey',70,'Fixed now. Thanks for supporting.'),
 ('agra_fatehabad',1,null,'amit_pandey',24,'Tourist buses hit this every few minutes.'),
 ('dwarkamor',1,null,'ritika_malhotra',4,'Someone will fall into this at night. There is no barricade at all.'),
 ('dwarkamor',2,1,'aman_khurana',6,'Called 155305 as well. Will add the complaint number once I get it.'),
 ('malviyanagar',1,null,'kavya_sharma',20,'The stretch near the Shivalik crossing is the worst.'),
 ('kaikhali',1,null,'ananya_das',4,'Same at the Chinar Park end. Cars are crawling to the airport.'),
 ('kochi_kakkanad',1,null,'lakshmi_menon',5,'Autos charge extra to come in here now. Supported.'),
 ('kochi_kakkanad',2,1,'anoop_thomas',30,'The municipal office says it is on the list after the rains. Will update here.'),
 ('coimbatore_avinashi',1,null,'venkatesh_iyer',8,'Two-wheelers swerve into the main lane at Lakshmi Mills because of these.'),
 ('mysuru_kukkarahalli',1,null,'harish_gowda',200,'Was in Mysuru on Sunday. The path is clean now.');

do $$
declare c record;
begin
  for c in
    select dc.*, r.rid, r.created_at as r_at, a.uid,
           (select p.cid from d2_comments p where p.k = dc.k and p.n = dc.parent_n) as parent_cid
    from d2_comments dc join d2_reports r on r.k = dc.k join d2_all a on a.username = dc.author
    order by r.created_at + make_interval(secs => (dc.hours_after * 3600)::int)
  loop
    if c.r_at + make_interval(secs => (c.hours_after * 3600)::int) > now() then
      raise exception 'Demo comment % #% would be in the future', c.k, c.n;
    end if;
    insert into public.comments (id, report_id, author_id, parent_id, body, created_at)
    values (c.cid, c.rid, c.uid, c.parent_cid, c.body, c.r_at + make_interval(secs => (c.hours_after * 3600)::int));
  end loop;
  if (select count(*) from public.comments where id in (select cid from d2_comments)) <> (select count(*) from d2_comments) then
    raise exception 'Some demo comments did not match an author';
  end if;
end $$;

-- Notifications generated above went to demo accounts nobody can sign in to; drop them.
delete from public.notifications where user_id in (select uid from d2_all);

drop table d2_comments; drop table d2_events; drop table d2_reports; drop table d2_all; drop table d2_users;

select
  (select count(*) from auth.users where email like '%@demo.civicsense.test') as demo_users,
  (select count(*) from public.reports r join auth.users u on u.id = r.reporter_id where u.email like '%@demo.civicsense.test') as demo_reports,
  (select count(*) from public.report_supports s join auth.users u on u.id = s.user_id where u.email like '%@demo.civicsense.test') as demo_supports,
  (select count(*) from public.comments c join auth.users u on u.id = c.author_id where u.email like '%@demo.civicsense.test') as demo_comments;
