-- =====================================================================
-- CivicSense DEMO DATA (for presentations only)
--
-- 40 fictional citizens, 42 fictional civic-issue reports across India,
-- with supports, follows, comments, reporter-recorded status updates,
-- verifications, duplicate links and one CPGRAMS escalation.
--
-- Everything here is made up: people, reports, comments and the
-- complaint reference numbers. Places and civic bodies are real.
-- Demo accounts use the reserved domain demo.civicsense.test, have no
-- password (they cannot sign in), and carry civicsense_demo=true in
-- raw_app_meta_data.
--
-- Remove it all with supabase/seed/demo_cleanup.sql.
-- Run as the postgres role: paste into the SQL editor, or
--   psql --single-transaction -f supabase/seed/demo_seed.sql
-- Not idempotent: refuses to
-- run while demo data exists.
-- =====================================================================

do $$ begin
  if exists (select 1 from auth.users where email like '%@demo.civicsense.test') then
    raise exception 'Demo data is already loaded. Run demo_cleanup.sql first.';
  end if;
end $$;

select setseed(0.2026);

-- ---------------------------------------------------------------- users
create temp table d_users (
  uid uuid primary key default gen_random_uuid(),
  username text unique, display_name text, city text, state text, joined_days int, bio text
);

insert into d_users (username, display_name, city, state, joined_days, bio) values
 ('amit_desai','Amit Desai','Mumbai','Maharashtra',182,'Andheri East. Cycling to work when the roads allow it.'),
 ('sameer_kadam','Sameer Kadam','Mumbai','Maharashtra',150,''),
 ('imran_shaikh','Imran Shaikh','Mumbai','Maharashtra',96,'Bandra West resident.'),
 ('rohan_mehta','Rohan Mehta','Mumbai','Maharashtra',201,'Ghatkopar. Building society secretary.'),
 ('aisha_siddiqui','Aisha Siddiqui','Mumbai','Maharashtra',77,''),
 ('faisal_ansari','Faisal Ansari','Mumbai','Maharashtra',64,''),
 ('priyanka_more','Priyanka More','Mumbai','Maharashtra',120,'Goregaon East.'),
 ('kavya_sharma','Kavya Sharma','New Delhi','Delhi',143,'Lajpat Nagar. Clean air, please.'),
 ('vikram_singh','Vikram Singh','Delhi','Delhi',188,'Mayur Vihar Phase 1.'),
 ('rahul_verma','Rahul Verma','New Delhi','Delhi',110,''),
 ('ritika_malhotra','Ritika Malhotra','Delhi','Delhi',99,'Dwarka. Metro commuter.'),
 ('nikhil_gupta','Nikhil Gupta','New Delhi','Delhi',58,''),
 ('sunita_bhatt','Sunita Bhatt','Delhi','Delhi',131,''),
 ('gaurav_chauhan','Gaurav Chauhan','Gurugram','Haryana',72,'Daily Delhi-Gurugram commute.'),
 ('harish_gowda','Harish Gowda','Bengaluru','Karnataka',160,'HSR Layout.'),
 ('varun_menon','Varun Menon','Bengaluru','Karnataka',140,'Bellandur. ORR survivor.'),
 ('koramangala5_rwa','Koramangala 5th Block RWA','Bengaluru','Karnataka',210,'Residents'' welfare association, Koramangala 5th Block.'),
 ('divya_hegde','Divya Hegde','Bengaluru','Karnataka',85,''),
 ('meera_pillai','Meera Pillai','Bengaluru','Karnataka',117,'Whitefield.'),
 ('arjun_nair','Arjun Nair','Bengaluru','Karnataka',175,''),
 ('karthik_rao','Karthik Rao','Bengaluru','Karnataka',46,''),
 ('sneha_reddy','Sneha Reddy','Hyderabad','Telangana',133,'Madhapur.'),
 ('abdul_rahman','Abdul Rahman','Hyderabad','Telangana',158,'Ameerpet.'),
 ('nazia_qureshi','Nazia Qureshi','Hyderabad','Telangana',69,'Kukatpally.'),
 ('srinivas_naidu','Srinivas Naidu','Hyderabad','Telangana',101,''),
 ('deepa_krishnan','Deepa Krishnan','Chennai','Tamil Nadu',167,'Velachery.'),
 ('lakshmi_narayanan','Lakshmi Narayanan','Chennai','Tamil Nadu',124,''),
 ('priya_iyer','Priya Iyer','Chennai','Tamil Nadu',93,'Adyar.'),
 ('ganesh_subramanian','Ganesh Subramanian','Chennai','Tamil Nadu',80,''),
 ('vignesh_kumar','Vignesh Kumar','Chennai','Tamil Nadu',52,''),
 ('ananya_das','Ananya Das','Kolkata','West Bengal',146,'Ballygunge.'),
 ('shreya_banerjee','Shreya Banerjee','Kolkata','West Bengal',112,''),
 ('subhajit_ghosh','Subhajit Ghosh','Kolkata','West Bengal',61,'Behala.'),
 ('aditya_kulkarni','Aditya Kulkarni','Pune','Maharashtra',178,'Kothrud.'),
 ('pooja_joshi','Pooja Joshi','Pune','Maharashtra',90,''),
 ('tejas_patil','Tejas Patil','Pune','Maharashtra',41,'Baner.'),
 ('tanvi_shah','Tanvi Shah','Ahmedabad','Gujarat',107,''),
 ('sanjay_patel','Sanjay Patel','Ahmedabad','Gujarat',152,'Navrangpura.'),
 ('neha_agarwal','Neha Agarwal','Jaipur','Rajasthan',66,''),
 ('suresh_yadav','Suresh Yadav','Lucknow','Uttar Pradesh',88,'');

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       username || '@demo.civicsense.test', '', now() - make_interval(days => joined_days),
       '', '', '', '',
       '{"provider":"email","providers":["email"],"civicsense_demo":true}'::jsonb,
       jsonb_build_object('username', username, 'display_name', display_name, 'home_city', city, 'home_state', state),
       now() - make_interval(days => joined_days), now() - make_interval(days => joined_days)
from d_users;

update public.profiles p set created_at = now() - make_interval(days => u.joined_days), bio = u.bio
from d_users u where p.id = u.uid;

-- -------------------------------------------------------------- reports
-- sub_state: submission state on the official channel as recorded by the reporter
create temp table d_reports (
  rid uuid primary key default gen_random_uuid(),
  k text unique, reporter text, anon boolean, days_ago numeric,
  title text, description text, cat text, subcat text, sev public.report_severity, urg public.report_urgency,
  lat double precision, lng double precision, address text, landmark text, locality text, ward text,
  city text, district text, state text, pincode text,
  auth_slug text, dept text, supports int,
  sub_state public.submission_state, ref text, ref_days_ago numeric,
  created_at timestamptz
);

insert into d_reports (k, reporter, anon, days_ago, title, description, cat, subcat, sev, urg, lat, lng, address, landmark, locality, ward, city, district, state, pincode, auth_slug, dept, supports, sub_state, ref, ref_days_ago) values
-- Mumbai
('marol','amit_desai',false,9,'Crater-sized potholes at Marol Naka junction, Andheri-Kurla Road',
 'Three deep potholes right below the Marol Naka metro station on the Andheri-Kurla Road, on the lane going towards Saki Naka. The biggest one is about a metre wide. Autos and bikes brake suddenly to avoid it and traffic backs up till the Mittal Estate signal every evening. Two-wheeler riders have skidded here after dark.',
 'pothole','pothole_cluster','high','urgent',19.10862,72.87968,'Andheri-Kurla Road, Marol Naka, Andheri East','Below Marol Naka metro station, lane towards Saki Naka','Marol','K/East','Mumbai','Mumbai Suburban','Maharashtra','400059','mcgm','Roads & Traffic',27,'manual_verification_required','KE/2026/04417',8.7),
('dadar','sameer_kadam',false,15,'Broken paver blocks and open cable trench on Ranade Road footpath',
 'The footpath on Ranade Road has been dug up for cable work and left with loose paver blocks and an open trench about two feet deep. Senior citizens and people carrying flower baskets from the market are forced to walk on the road. The trench has no barricade or warning tape.',
 'road_damage','footpath','medium','soon',19.01903,72.84178,'Ranade Road, Dadar West','Opposite the flower market lane, near Dadar station west exit','Dadar West','G/North','Mumbai','Mumbai City','Maharashtra','400028','mcgm','Roads & Traffic',14,'redirected',null,14.8),
('bandra','imran_shaikh',false,3,'Garbage not collected for four days at Hill Road bin point',
 'The community bin point on Hill Road has not been cleared since Thursday. Bags are now spilling onto the road and stray dogs tear them open every night. The smell reaches the bus stop and the shops next to it.',
 'waste','uncollected','medium','soon',19.05452,72.83381,'Hill Road, Bandra West','Next to the bus stop near the Mehboob Studio lane','Bandra West','H/West','Mumbai','Mumbai Suburban','Maharashtra','400050','mcgm','Solid Waste Management',11,'awaiting_user_submission',null,null),
('ghatkopar','rohan_mehta',false,21,'Water pipeline leaking continuously on LBS Marg, Ghatkopar West',
 'Clean water has been gushing out of a joint near the road divider on LBS Marg for over a week. It is wasting thousands of litres a day and has made the road surface slippery. Water pressure in the buildings on the lane behind has also dropped.',
 'water_leakage','pipeline_burst','high','urgent',19.08897,72.90652,'LBS Marg, Ghatkopar West','Near Shreyas cinema signal','Ghatkopar West','N','Mumbai','Mumbai Suburban','Maharashtra','400086','mcgm','Hydraulic Engineering (Water Supply)',19,'manual_verification_required','N/2026/01562',20.2),
('powai','aisha_siddiqui',false,2,'Cracked gulmohar branch hanging over Central Avenue, Hiranandani Powai',
 'A big branch of the gulmohar tree near the Galleria bus stop has split and is hanging about three metres above the road, held up only by a few smaller branches. School buses stop right under it every morning. It could come down with the next strong wind.',
 'tree_hazard','fallen_tree','high','urgent',19.11702,72.91003,'Central Avenue, Hiranandani Gardens, Powai','Near the Galleria bus stop, school bus pick-up point','Powai','S','Mumbai','Mumbai Suburban','Maharashtra','400076','mcgm','Gardens & Tree Authority',8,'redirected',null,1.9),
('kurla','faisal_ansari',false,6,'Buses and tempos parked in double rows outside Kurla depot, LBS Road',
 'Private buses and goods tempos are parked in two rows outside the depot from evening till morning, leaving a single lane on LBS Road. Ambulances heading to the hospital on this road get stuck in the jam. This happens every day.',
 'traffic','illegal_parking','medium','soon',19.07048,72.87902,'LBS Road, Kurla West','Outside Kurla bus depot gate','Kurla West','L','Mumbai','Mumbai Suburban','Maharashtra','400070','mcgm','Ward Office',6,'awaiting_user_submission',null,null),
('goregaon','priyanka_more',true,12,'Six streetlights not working on Aarey Road, Goregaon East',
 'Six consecutive streetlights on Aarey Road have been off for about two weeks. The stretch is completely dark after 7 pm and women walking back from the station have stopped using it. There is no footpath here, so people walk on the road in the dark.',
 'streetlight','light_off','medium','soon',19.16403,72.86005,'Aarey Road, Goregaon East','Between the Dinkar Rao Desai Marg junction and Aarey check naka','Goregaon East','P/South','Mumbai','Mumbai Suburban','Maharashtra','400063','mcgm','Street Lighting',12,'manual_verification_required','PS/2026/02219',11),
-- Delhi NCR
('lajpat','kavya_sharma',false,4,'Garbage being burnt every night behind Lajpat Nagar II Central Market',
 'Waste from the market is piled in the back lane and set on fire around 10 pm almost every night. With the AQI already above 400 this week, the smoke fills the houses on the lane. The fire also spreads close to parked scooters and an electricity box.',
 'waste','burning','high','urgent',28.56831,77.24358,'Central Market, Lajpat Nagar II','Behind the market, in the back lane near the dhalao','Lajpat Nagar II',null,'New Delhi','South East Delhi','Delhi','110024','mcd','Department of Environment Management Services',31,'redirected',null,3.6),
('mayurvihar','vikram_singh',false,24,'Sewage overflowing from manhole into Pocket 2 lane, Mayur Vihar Phase 1',
 'Sewage has been overflowing from the manhole at the lane entrance for over three weeks. The whole lane smells and people have to walk through dirty water to reach the milk booth and the park. Neighbours have called the helpline several times.',
 'drainage','sewage_overflow','high','urgent',28.60618,77.29352,'Pocket 2, Mayur Vihar Phase 1','Near the DDA park gate opposite the milk booth','Mayur Vihar Phase 1',null,'Delhi','East Delhi','Delhi','110091','djb','Sewerage',22,'manual_verification_required','DJB/E/1129847',23),
('karolbagh','rahul_verma',false,1.5,'Illegal parking squeezes Ajmal Khan Road to one lane every evening',
 'Cars and delivery vans are parked on both sides of Ajmal Khan Road from 5 pm onwards, and some are double-parked outside the shops. Only one lane is left for traffic and e-rickshaws, and pedestrians walk in the middle of the road.',
 'traffic','illegal_parking','medium','soon',28.65128,77.19061,'Ajmal Khan Road, Karol Bagh','Between Gaffar Market and Karol Bagh metro gate 6','Karol Bagh',null,'New Delhi','Central Delhi','Delhi','110005','delhi-traffic-police','Traffic Management',9,'awaiting_user_submission',null,null),
('dwarka','ritika_malhotra',false,18,'Streetlights off on the service road outside Dwarka Sector 10 metro',
 'Most of the streetlights on the service road between the Sector 10 metro station and the market have been off for over a week. People coming out of the metro late at night walk through a dark stretch with parked cars on one side.',
 'streetlight','light_off','medium','soon',28.58118,77.05772,'Service Road, Sector 10, Dwarka','Between metro station gate 2 and Sector 10 market','Dwarka Sector 10',null,'Delhi','South West Delhi','Delhi','110075','mcd','Electrical (Street Lighting)',15,'manual_verification_required','MCD311-6624519',17),
('ito','nikhil_gupta',false,0.4,'Traffic signal blinking amber at ITO crossing during peak hours',
 'The signal at the ITO crossing has been blinking amber since about 5 pm. Vehicles from all four sides are pushing in at once and buses are stuck in the middle of the junction. There was no traffic police at the crossing when I passed.',
 'traffic','signal_failure','high','urgent',28.62889,77.24083,'ITO crossing, Bahadur Shah Zafar Marg','At the ITO intersection, towards Vikas Marg','ITO',null,'New Delhi','Central Delhi','Delhi','110002','delhi-traffic-police','Traffic Management',7,'awaiting_user_submission',null,null),
('rohini','sunita_bhatt',true,6,'No water supply for three days in Rohini Sector 7 pockets',
 'Pockets B-4 and B-5 in Sector 7 have had no piped water since Sunday morning. Residents are buying water cans and the one tanker that came was not enough. Elderly residents on upper floors are struggling the most.',
 'water_supply','no_supply','high','urgent',28.71012,77.11503,'Sector 7, Rohini','Near the Sector 7 market, Pocket B-5','Rohini Sector 7',null,'Delhi','North West Delhi','Delhi','110085','djb','Water Supply',18,'manual_verification_required','DJB/NW/1131052',5.5),
('gurugram','gaurav_chauhan',false,8,'Deep potholes on NH-48 service lane near Kherki Daula toll plaza',
 'The service lane on the Jaipur-bound side just before the Kherki Daula toll plaza is full of deep potholes. Trucks swerve into the main carriageway to avoid them and two-wheelers have no safe path. The stretch has no lights at night.',
 'pothole','pothole_cluster','high','urgent',28.39528,76.98264,'NH-48 service lane, Kherki Daula','Before the toll plaza, Jaipur-bound service lane','Kherki Daula',null,'Gurugram','Gurugram','Haryana','122004','nhai','Highway Operations',13,'awaiting_user_submission',null,null),
-- Bengaluru
('silkboard','harish_gowda',false,5,'Massive potholes on the Silk Board flyover ramp towards HSR Layout',
 'The left turn from the Silk Board flyover ramp towards HSR Layout has a cluster of deep potholes across both lanes. After the October rains the patchwork has completely washed away. Buses crawl over it and scooters are falling almost daily.',
 'pothole','pothole_cluster','high','urgent',12.91758,77.62381,'Hosur Road, Silk Board Junction','At the left turn from the flyover ramp towards HSR Layout','Madiwala',null,'Bengaluru','Bengaluru Urban','Karnataka','560068','gba','Road Infrastructure',34,'manual_verification_required','SAH-8817264',4.6),
('bellandur','varun_menon',false,11,'Craters on Outer Ring Road service lane opposite Ecospace, Bellandur',
 'The ORR service lane opposite the Ecospace gate has craters deep enough to damage a car''s underside. Water stays in them for days after rain. Two-wheelers now use the main carriageway, which is dangerous at peak hours.',
 'pothole','pothole_single','high','urgent',12.92617,77.68031,'Outer Ring Road service road, Bellandur','Opposite RMZ Ecospace gate','Bellandur',null,'Bengaluru','Bengaluru Urban','Karnataka','560103','gba','Road Infrastructure',26,'manual_verification_required','SAH-8790311',10.4),
('koramangala','koramangala5_rwa',false,7,'Garbage black spot back again on 17th Main, Koramangala 5th Block',
 'The corner plot at the 6th Cross junction on 17th Main has turned into a garbage dump again. Mixed waste, construction debris and food waste are being thrown here at night. It was cleared in August but dumping started again within weeks.',
 'waste','illegal_dumping','medium','soon',12.93518,77.61873,'17th Main Road, Koramangala 5th Block','At the corner plot on the 6th Cross junction, opposite the bakery','Koramangala 5th Block',null,'Bengaluru','Bengaluru Urban','Karnataka','560095','gba','Solid Waste Management',21,'manual_verification_required','SAH-8762155',6.5),
('indiranagar','divya_hegde',false,2,'Footpath on 100 Feet Road dug up and abandoned near 12th Main',
 'A stretch of about 30 metres of the footpath on 100 Feet Road has been dug up and left open for over a week. Broken slabs and loose soil are piled on the side and people are walking on the road next to fast traffic.',
 'road_damage','footpath','medium','soon',12.97162,77.64112,'100 Feet Road, HAL 2nd Stage, Indiranagar','Near the 12th Main junction','Indiranagar',null,'Bengaluru','Bengaluru Urban','Karnataka','560038','gba','Road Infrastructure',10,'awaiting_user_submission',null,null),
('whitefield','meera_pillai',false,13,'Drinking water main leaking on ITPL Main Road for two weeks',
 'A drinking water pipe is leaking from under the road near the Hoodi junction bus stop. Water flows along the road day and night and has started eroding the edge of the tar. Apartments on the stretch report low pressure in the mornings.',
 'water_leakage','pipeline_burst','high','urgent',12.98583,77.72904,'ITPL Main Road, Whitefield','Near the Hoodi junction bus stop','Whitefield',null,'Bengaluru','Bengaluru Urban','Karnataka','560066','bwssb','Water Supply',16,'manual_verification_required','BWSSB-1916-554120',12),
('hsr','arjun_nair',false,20,'Streetlights out on 27th Main, HSR Layout Sector 2',
 'Five streetlights on 27th Main between the BDA complex and the Agara lake road have not been working for ten days. Joggers and people walking back from the bus stop use this road late in the evening.',
 'streetlight','light_off','medium','soon',12.91052,77.64683,'27th Main Road, HSR Layout Sector 2','Between the BDA complex and Agara lake road','HSR Layout',null,'Bengaluru','Bengaluru Urban','Karnataka','560102','gba','Electrical (Street Lighting)',9,'manual_verification_required','SAH-8701448',19),
('hebbal','karthik_rao',false,0.2,'Signal at Hebbal flyover down-ramp not working',
 'The traffic signal at the bottom of the Hebbal flyover down-ramp towards Mekhri Circle is off. There is no traffic police at the junction and vehicles from the service road are cutting across. Traffic is backed up onto the flyover.',
 'traffic','signal_failure','high','urgent',13.03518,77.59662,'Bellary Road, Hebbal','At the bottom of the Hebbal flyover down-ramp, towards Mekhri Circle','Hebbal',null,'Bengaluru','Bengaluru Urban','Karnataka','560024','bengaluru-traffic-police','Traffic Management',5,'awaiting_user_submission',null,null),
('marathahalli','divya_hegde',true,3,'Open storm drain without slab next to Marathahalli bridge bus stop',
 'The storm drain next to the bus stop below Marathahalli bridge has a missing slab for about two metres. It is right where people step off the bus, and it is hard to see at night or when the drain is full after rain.',
 'drainage','open_drain','high','urgent',12.95632,77.70078,'Outer Ring Road, Marathahalli','At the bus stop below Marathahalli bridge, KR Puram side','Marathahalli',null,'Bengaluru','Bengaluru Urban','Karnataka','560037','gba','Storm Water Drains',12,'redirected',null,2.8),
-- Hyderabad
('madhapur','sneha_reddy',false,10,'Potholes on Hitech City main road near Cyber Towers signal',
 'The approach to the Cyber Towers signal from the Shilparamam side has several potholes in the left two lanes. Cabs and buses swerve suddenly to avoid them and the evening jam stretches back to the flyover.',
 'pothole','pothole_cluster','medium','soon',17.45018,78.38123,'Hitech City Main Road, Madhapur','On the approach to Cyber Towers signal from Shilparamam','Madhapur',null,'Hyderabad','Rangareddy','Telangana','500081','ghmc','Engineering (Roads)',17,'manual_verification_required','GHMC-24410937',9.3),
('ameerpet','abdul_rahman',false,26,'Road floods ankle-deep after every rain at Ameerpet metro junction',
 'Every time it rains for more than twenty minutes, the junction under the Ameerpet metro station floods ankle-deep. Commuters have to wade through water to reach the metro stairs and two-wheelers stall in the middle of the road.',
 'flooding',null,'high','soon',17.43742,78.44831,'Ameerpet X Roads','Under the Ameerpet metro station, towards SR Nagar','Ameerpet',null,'Hyderabad','Hyderabad','Telangana','500016','ghmc','Storm Water Drains',20,'manual_verification_required','GHMC-24187210',24.5),
('kphb','nazia_qureshi',false,2,'Muddy, foul-smelling tap water in KPHB Colony 4th Phase',
 'Since yesterday morning the tap water in several blocks of KPHB 4th Phase is brown and smells of sewage. Families are buying drinking water and a few children have stomach complaints. Residents suspect a pipeline is mixing with a drain line nearby.',
 'water_supply','contaminated','critical','emergency',17.49253,78.39651,'KPHB Colony 4th Phase, Kukatpally','Behind the 4th Phase bus stop','Kukatpally',null,'Hyderabad','Medchal-Malkajgiri','Telangana','500072','hmwssb','Water Supply',14,'manual_verification_required','HMWSSB-2026-77310',1.8),
('banjara','srinivas_naidu',false,14,'Uprooted tree blocking half of Road No. 12, Banjara Hills',
 'A large tree came down in last night''s storm and is lying across half of Road No. 12. Cars are squeezing past on one side and the branches are resting on a power line.',
 'tree_hazard','fallen_tree','high','emergency',17.41163,78.43762,'Road No. 12, Banjara Hills','Near the Road No. 12 bus stop','Banjara Hills',null,'Hyderabad','Hyderabad','Telangana','500034','ghmc','Urban Biodiversity',7,'manual_verification_required','GHMC-24302285',13.4),
-- Chennai (northeast monsoon; Velachery cluster)
('velachery1','deepa_krishnan',false,6,'Velachery Main Road under knee-deep water near Vijayanagar bus terminus',
 'After two days of heavy rain, Velachery Main Road near the Vijayanagar bus terminus is under knee-deep water. Buses are being diverted, shops are closed and water is not draining at all. The drains on both sides look completely choked.',
 'flooding',null,'high','urgent',12.97901,80.21852,'Velachery Main Road, Vijayanagar','At the Vijayanagar bus terminus junction','Velachery',null,'Chennai','Chennai','Tamil Nadu','600042','gcc','Storm Water Drains',29,'manual_verification_required','GCC-1913-337581',5.6),
('velachery2','lakshmi_narayanan',false,5,'Stagnant rainwater for four days on 100 Feet Bypass Road, Velachery',
 'Rainwater has been standing on the 100 Feet Bypass Road near the mall junction for four days. It is turning green and mosquitoes are everywhere. Vehicles splash pedestrians at the bus stop.',
 'flooding',null,'medium','soon',12.98121,80.22018,'100 Feet Bypass Road, Velachery','Near the mall junction','Velachery',null,'Chennai','Chennai','Tamil Nadu','600042','gcc','Storm Water Drains',15,'awaiting_user_submission',null,null),
('velachery3','priya_iyer',false,4,'Storm water drain choked with silt and plastic on Taramani Link Road',
 'The storm water drain inlet opposite Velachery MRTS station is completely blocked with silt, plastic and leaves. Rainwater is flowing past it onto the road instead of into the drain.',
 'drainage','blocked_drain','high','urgent',12.98222,80.22403,'Taramani Link Road, Velachery','Opposite Velachery MRTS station','Velachery',null,'Chennai','Chennai','Tamil Nadu','600042','gcc','Storm Water Drains',11,'awaiting_user_submission',null,null),
('velachery4','ganesh_subramanian',true,1,'Rainwater entering ground-floor houses on Vijayanagar 3rd Main Road',
 'Water from the main road has started entering ground-floor homes on 3rd Main Road. Several elderly residents live here and power has been switched off on the street for safety. Water level is still rising.',
 'flooding',null,'critical','emergency',12.97752,80.21703,'3rd Main Road, Vijayanagar, Velachery','Near the Vijayanagar park','Velachery',null,'Chennai','Chennai','Tamil Nadu','600042','gcc','Storm Water Drains',19,'awaiting_user_submission',null,null),
('tnagar','vignesh_kumar',false,16,'Hawker stalls occupy the entire footpath on Usman Road, T. Nagar',
 'The footpath on Usman Road between Ranganathan Street and the bus terminus is fully occupied by stalls and their goods. Pedestrians, including families with children, are forced to walk on the road between buses and autos.',
 'public_infrastructure','encroachment','medium','routine',13.04018,80.23362,'Usman Road, T. Nagar','Between Ranganathan Street and T. Nagar bus terminus','T. Nagar',null,'Chennai','Chennai','Tamil Nadu','600017','gcc','Zonal Office',8,'redirected',null,15.5),
('adyar','ganesh_subramanian',false,19,'Sewage mixing with rainwater on LB Road, Adyar',
 'Sewage is overflowing from a manhole on LB Road and mixing with the rainwater on the road. The stretch smells badly and people walking to the bus stop have no choice but to walk through it.',
 'drainage','sewage_overflow','high','urgent',13.00083,80.25692,'Lattice Bridge Road, Adyar','Near the Indira Nagar 2nd Avenue junction','Adyar',null,'Chennai','Chennai','Tamil Nadu','600020','cmwssb','Sewerage',13,'manual_verification_required','CMWSSB-112874',18),
-- Kolkata
('gariahat','ananya_das',false,8,'Garbage vat overflowing on Gariahat Road (South) near the market',
 'The garbage vat near the Gariahat market lane overflows onto the footpath by afternoon every day. Vendors and shoppers walk around piles of waste, and it blocks part of the bus stop.',
 'waste','uncollected','medium','soon',22.51752,88.36621,'Gariahat Road (South), Ballygunge','Near the Gariahat market lane, opposite the bus stop','Ballygunge',null,'Kolkata','Kolkata','West Bengal','700019','kmc','Solid Waste Management',10,'manual_verification_required','KMC-CON-66812',7.4),
('parkcircus','shreya_banerjee',false,22,'Waterlogging at Park Circus seven-point crossing after every shower',
 'Even a short shower leaves the Park Circus seven-point crossing waterlogged for hours. Cars stall, buses push water onto the footpaths and pedestrians have to wade across the crossing.',
 'flooding',null,'medium','soon',22.53941,88.36832,'Park Circus Seven Point Crossing','At the seven-point crossing, towards the tram depot','Park Circus',null,'Kolkata','Kolkata','West Bengal','700017','kmc','Drainage & Sewerage',16,'manual_verification_required','KMC-DRN-65930',20.5),
('behala','subhajit_ghosh',false,3,'Broken road and potholes on Diamond Harbour Road near Behala Chowrasta',
 'The stretch of Diamond Harbour Road next to the Behala Chowrasta construction barricades has broken edges and several potholes. With the road already narrowed, buses and autos keep hitting them.',
 'pothole','pothole_cluster','medium','soon',22.49853,88.31852,'Diamond Harbour Road, Behala','Near the Behala Chowrasta construction barricade','Behala',null,'Kolkata','Kolkata','West Bengal','700034','kmc','Roads',9,'awaiting_user_submission',null,null),
-- Pune
('kothrud','aditya_kulkarni',false,9,'Pothole patchwork washed out again on Paud Road, Kothrud',
 'The potholes on Paud Road near the Vanaz metro station were patched in September and the patches have already washed out. The left lane is broken for about 50 metres and buses move into the right lane suddenly.',
 'pothole','pothole_cluster','medium','soon',18.50792,73.80651,'Paud Road, Kothrud','Near Vanaz metro station','Kothrud',null,'Pune','Pune','Maharashtra','411038','pmc','Road Department',12,'manual_verification_required','PMC-C-2026-48211',8.4),
('fcroad','pooja_joshi',false,17,'Paver blocks missing on FC Road footpath outside the college gate',
 'Several paver blocks are missing from the footpath right outside the main college gate on FC Road, leaving holes about a hand deep. Students crowd this footpath every morning and people keep tripping.',
 'road_damage','footpath','low','routine',18.52321,73.84101,'Fergusson College Road, Shivajinagar','Outside Fergusson College main gate','Shivajinagar',null,'Pune','Pune','Maharashtra','411004','pmc','Road Department',8,'manual_verification_required','PMC-C-2026-47390',16),
('baner','tejas_patil',false,1,'Dry waste being burnt in an open plot on Baner Road every evening',
 'Dry waste and leaves are being burnt in the open plot behind the Baner bus stop around 7 pm every day. The smoke drifts into the housing societies on both sides of the road.',
 'waste','burning','high','soon',18.55942,73.78753,'Baner Road, Baner','Behind the Baner bus stop, in the open plot','Baner',null,'Pune','Pune','Maharashtra','411045','pmc','Solid Waste Management',6,'awaiting_user_submission',null,null),
-- Ahmedabad
('maninagar','tanvi_shah',false,4,'Yellowish, foul-smelling water supply in Maninagar East',
 'For the past two days the morning water supply in our lanes has been yellowish and smells bad. Several families have stopped using it for cooking. Neighbouring societies report the same.',
 'water_supply','contaminated','high','urgent',22.99582,72.60331,'Maninagar East','Behind Maninagar railway station, east side','Maninagar',null,'Ahmedabad','Ahmedabad','Gujarat','380008','amc','Water Supply',11,'manual_verification_required','CCRS-2026-120117',3.7),
('cgroad','sanjay_patel',false,13,'Half the streetlights on CG Road off after cable theft',
 'About half of the streetlights on CG Road between Municipal Market and Swastik Char Rasta are off. Shopkeepers say the underground cable was stolen. The road is busy till late and the dark patches are unsafe for pedestrians.',
 'streetlight','light_off','medium','soon',23.03052,72.55953,'C G Road, Navrangpura','Between Municipal Market and Swastik Char Rasta','Navrangpura',null,'Ahmedabad','Ahmedabad','Gujarat','380009','amc','Light Department',7,'manual_verification_required','CCRS-2026-118842',11.5),
-- Cities without a registered civic body (CPGRAMS fallback)
('jaipur','neha_agarwal',false,7,'Sunken road patch on MI Road near Panch Batti circle',
 'A patch of MI Road near Panch Batti circle has sunk by several inches after a pipeline repair. Cars hit it hard and two-wheelers lose balance. It is hard to see at night.',
 'road_damage','road_surface','medium','soon',26.91652,75.80903,'MI Road','Near Panch Batti circle','MI Road',null,'Jaipur','Jaipur','Rajasthan','302001','cpgrams','Public Grievances',5,'awaiting_user_submission',null,null),
('lucknow','suresh_yadav',false,12,'Overflowing drain behind Hazratganj market spills onto the road',
 'The open drain in the lane behind the Hazratganj main market is overflowing and dirty water is spreading onto the road. The lane is used by shoppers and delivery vehicles all day.',
 'drainage','open_drain','medium','soon',26.85052,80.94652,'Hazratganj','Behind the Hazratganj main market','Hazratganj',null,'Lucknow','Lucknow','Uttar Pradesh','226001','cpgrams','Public Grievances',4,'awaiting_user_submission',null,null);

update d_reports set created_at = now() - make_interval(secs => (days_ago * 86400)::int);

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
from d_reports r
join d_users u on u.username = r.reporter
join public.authorities a on a.slug = r.auth_slug
join public.authority_departments d on d.authority_id = a.id and d.name = r.dept
join public.categories c on c.slug = r.cat
order by r.created_at;  -- public codes follow report age

do $$ begin
  if (select count(*) from public.reports where id in (select rid from d_reports)) <> (select count(*) from d_reports) then
    raise exception 'Some demo reports did not match an authority/department/category';
  end if;
end $$;

insert into public.report_status_history (report_id, from_status, to_status, changed_by, actor_role, created_at)
select r.rid, null, 'submitted', case when r.anon then null else u.uid end, 'citizen', r.created_at
from d_reports r join d_users u on u.username = r.reporter;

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
from d_reports r
join public.reports rep on rep.id = r.rid
join public.authorities a on a.slug = r.auth_slug
join public.authority_departments d on d.authority_id = a.id and d.name = r.dept
join public.categories c on c.slug = r.cat
left join public.authority_integrations i on i.authority_id = a.id and i.adapter_key = 'web_portal';

-- ------------------------------------------- reporter-recorded status updates
create temp table d_events (k text, days_ago numeric, to_status public.report_status, note text);
insert into d_events values
 ('marol',8.6,'acknowledged','Called 1916. Complaint registered and forwarded to the K/East ward roads department.'),
 ('marol',3.2,'in_progress','BMC contractor put up barricades and started cold-mix patching on the first pothole this morning.'),
 ('ghatkopar',19.5,'acknowledged','Complaint registered on the MCGM portal. The ward N hydraulic engineer''s office called back for the exact spot.'),
 ('ghatkopar',16,'in_progress','Road dug up around the joint; water supply to the lane was shut from 10 am to 4 pm for the repair.'),
 ('ghatkopar',14.5,'resolved','Joint replaced and the road refilled. No water on the road since yesterday evening.'),
 ('ghatkopar',13,'verified',null),
 ('goregaon',10.5,'acknowledged','Ward P/South electrical section noted the complaint over the 1916 helpline.'),
 ('goregaon',6,'in_progress','Saw a ladder van checking the poles today. Two lights are working again.'),
 ('goregaon',1.5,'resolved','All six lights on the stretch are working as of tonight.'),
 ('mayurvihar',22,'acknowledged','DJB helpline registered the complaint and said the sewer line would be desilted within 48 hours.'),
 ('dwarka',16.5,'acknowledged','Registered on the MCD 311 app. Status shows it was forwarded to the Electrical department, South West Zone.'),
 ('dwarka',13.9,'in_progress','Contractor crew replaced the cable on two poles. The rest are still off.'),
 ('dwarka',9,'resolved','All lights on the service road are working now.'),
 ('dwarka',8,'verified',null),
 ('rohini',5,'acknowledged','DJB control room said a valve on the supply line is faulty and tankers will be sent until it is repaired.'),
 ('silkboard',4,'acknowledged','Complaint registered on the Sahaaya app; it shows as assigned to the ward engineer.'),
 ('bellandur',9,'acknowledged','Ward engineer acknowledged the complaint on the Sahaaya app.'),
 ('bellandur',4,'in_progress','Road crew filled two of the craters with hot mix tonight. The rest are still open.'),
 ('koramangala',6,'acknowledged','Called the solid waste helpline; the ward health inspector visited the spot.'),
 ('koramangala',4,'in_progress','Garbage cleared by the truck this morning, and marshals were posted at the corner for two nights.'),
 ('koramangala',2,'resolved','Spot cleaned up and planters placed at the corner. No dumping since.'),
 ('koramangala',1,'verified',null),
 ('whitefield',11,'acknowledged','BWSSB helpline registered the complaint; a valve man visited and marked the spot.'),
 ('hsr',18,'acknowledged','Complaint registered with the electrical department on the Sahaaya app.'),
 ('hsr',16,'in_progress','Electrical team checked the feeder panel at the corner.'),
 ('hsr',15,'resolved','All lights on 27th Main are working again.'),
 ('hsr',14,'verified',null),
 ('madhapur',9,'acknowledged','Registered on the My GHMC app; forwarded to the Serilingampally zone engineering wing.'),
 ('madhapur',5,'in_progress','Patchwork started at night on the Shilparamam side.'),
 ('ameerpet',24,'acknowledged','GHMC helpline registered the complaint.'),
 ('ameerpet',21.9,'in_progress','GHMC monsoon emergency team desilted the drain inlet next to the metro pillar.'),
 ('ameerpet',17,'resolved','Heavy rain yesterday and the water drained within 20 minutes this time.'),
 ('ameerpet',15,'verified',null),
 ('banjara',13,'acknowledged','GHMC disaster response team was informed through the helpline.'),
 ('banjara',12.8,'in_progress','Response team arrived and started cutting the tree.'),
 ('banjara',12.5,'resolved','Tree cleared and the road is fully open.'),
 ('banjara',12,'verified',null),
 ('velachery1',5.5,'acknowledged','GCC helpline 1913 registered the complaint and said motor pumps are being deployed.'),
 ('velachery1',3,'in_progress','Two pumps running at the bus terminus junction. Water is down to ankle-deep.'),
 ('adyar',17,'acknowledged','Registered with Chennai Metrowater over the phone.'),
 ('adyar',12,'in_progress','Metrowater jetting machine cleared the sewer line near the junction.'),
 ('adyar',7,'resolved','No sewage on the road for the last three days.'),
 ('gariahat',7,'acknowledged','Registered with the KMC conservancy department over the phone; vat clearance promised by morning.'),
 ('parkcircus',20,'acknowledged','KMC drainage department registered the complaint.'),
 ('parkcircus',14,'in_progress','Pumping station near the crossing is running and the drain covers are being cleaned.'),
 ('parkcircus',6,'resolved','The last two showers cleared within half an hour.'),
 ('parkcircus',5,'verified',null),
 ('kothrud',8,'acknowledged','PMC Care complaint registered; marked as forwarded to the Kothrud ward office.'),
 ('fcroad',15,'acknowledged','Complaint registered on PMC Care.'),
 ('fcroad',11,'in_progress','Footpath repair work started near the gate.'),
 ('fcroad',8,'resolved','New paver blocks laid outside the gate.'),
 ('fcroad',7,'verified',null),
 ('cgroad',11,'acknowledged','AMC complaint registered; the light department noted it as cable theft.'),
 ('cgroad',6,'in_progress','Temporary overhead cable laid for four of the poles.');

do $$
declare
  e record;
  v_from public.report_status;
  v_at timestamptz;
begin
  for e in
    select ev.*, r.rid, case when r.anon then null else u.uid end as uid
    from d_events ev join d_reports r on r.k = ev.k join d_users u on u.username = r.reporter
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

-- Overdue report escalated to CPGRAMS by its reporter (awaiting their filing)
insert into public.report_authority_submissions (report_id, authority_id, integration_id, method, state,
  complaint_text, official_url, created_at, updated_at)
select r.rid, cp.id, i.id, 'web_portal', 'awaiting_user_submission',
       format(E'Subject: Escalation — unresolved civic complaint: %s\n\nA civic issue reported on %s to Delhi Jal Board has not been resolved by the expected date (%s).\nOriginal complaint reference: %s\n\nIssue: %s\nLocation: %s (GPS %s, %s)\nCurrent status: acknowledged\nPublic record with photos and timeline: http://localhost:3000/issues/%s\nCivicSense reference: %s\n\nRequest: please direct the concerned department to resolve the issue and share the action taken.',
         rep.title, to_char(rep.created_at, 'FMDD FMMonth YYYY'), to_char(rep.sla_due_at, 'FMDD FMMonth YYYY'), r.ref,
         rep.description, concat_ws(', ', rep.address, rep.city, rep.state),
         to_char(rep.latitude, 'FM990.000000'), to_char(rep.longitude, 'FM990.000000'), rep.id, rep.public_code),
       coalesce(i.official_url, cp.website_url), now() - interval '2 days', now() - interval '2 days'
from d_reports r
join public.reports rep on rep.id = r.rid
cross join (select id, website_url from public.authorities where slug = 'cpgrams') cp
left join public.authority_integrations i on i.authority_id = cp.id and i.adapter_key = 'web_portal'
where r.k = 'mayurvihar';

-- ------------------------------------------------------ duplicate links
insert into public.report_duplicates (report_id, candidate_id, similarity, distance_m, method, rationale, created_at)
select a.rid, b.rid, x.sim, x.dist, 'geo_text', x.why, a.created_at
from (values
  ('velachery2','velachery1',0.78,290,'Reporter saw this match and chose to submit separately'),
  ('velachery3','velachery1',0.58,540,null),
  ('velachery4','velachery1',0.71,230,'Reporter saw this match and chose to submit separately')
) as x(k, cand, sim, dist, why)
join d_reports a on a.k = x.k join d_reports b on b.k = x.cand;

-- --------------------------------------------- supports, follows, saves
-- Same-city users first, then others; timestamps spread between report and now (skewed recent)
insert into public.report_supports (report_id, user_id, created_at)
select r.rid, pick.uid,
       r.created_at + (now() - r.created_at) * (0.05 + 0.93 * power(random(), 0.55))
from d_reports r
cross join lateral (
  select u.uid from d_users u
  where u.username <> r.reporter
  order by (u.city = r.city) desc, md5(u.username || r.k)
  limit r.supports
) pick;

insert into public.report_follows (report_id, user_id, created_at)
select s.report_id, s.user_id, s.created_at
from public.report_supports s join d_reports r on r.rid = s.report_id
where random() < 0.35;

insert into public.saved_reports (report_id, user_id, created_at)
select s.report_id, s.user_id, s.created_at
from public.report_supports s join d_reports r on r.rid = s.report_id
where random() < 0.12;

-- Community confirmations on verified reports (people who live nearby)
insert into public.report_verifications (report_id, user_id, verdict, created_at)
select s.report_id, s.user_id, 'confirmed', greatest(s.created_at, rep.verified_at) + interval '3 hours'
from public.report_supports s
join public.reports rep on rep.id = s.report_id and rep.status = 'verified'
join d_reports r on r.rid = rep.id
join d_users u on u.uid = s.user_id and u.city = r.city
where greatest(s.created_at, rep.verified_at) + interval '3 hours' < now()
on conflict do nothing;

update public.reports rep set
  verify_confirm_count = (select count(*) from public.report_verifications v where v.report_id = rep.id and v.verdict = 'confirmed')
where rep.id in (select rid from d_reports);

-- ------------------------------------------------------------- comments
create temp table d_comments (
  cid uuid primary key default gen_random_uuid(),
  k text, n int, parent_n int, author text, hours_after numeric, body text
);
insert into d_comments (k, n, parent_n, author, hours_after, body) values
 ('marol',1,null,'sameer_kadam',5,'Same here, my bike almost went into the big one on Tuesday night. When it rains you can''t tell how deep it is.'),
 ('marol',2,null,'faisal_ansari',9,'The one on the Saki Naka side is even deeper. Added my support.'),
 ('marol',3,1,'amit_desai',10,'Exactly. I''m calling 1916 tomorrow morning and will add the complaint number here.'),
 ('marol',4,null,'rohan_mehta',140,'Patching crew was there this morning, they''ve done one so far. Let''s see if it holds.'),
 ('marol',5,4,'imran_shaikh',150,'Cold mix never lasts more than a month on this road. Hope they do it properly this time.'),
 ('dadar',1,null,'priyanka_more',20,'My mother tripped here last week. There isn''t even a red tape around the trench.'),
 ('dadar',2,null,'aisha_siddiqui',30,'Supported. The cable contractor should be made to restore it.'),
 ('bandra',1,null,'aisha_siddiqui',4,'It''s been like this since the long weekend. The truck skipped our lane too.'),
 ('bandra',2,null,'faisal_ansari',20,'Sharing this on our building group so more people support it.'),
 ('ghatkopar',1,null,'amit_desai',12,'This leak has been there for a while, the road near the divider is always wet.'),
 ('ghatkopar',2,1,'rohan_mehta',40,'BMC asked for the exact spot, I sent them the map link from this page. Helped a lot.'),
 ('ghatkopar',3,null,'priyanka_more',180,'Passed by today, the road is dry. Good to see it fixed.'),
 ('powai',1,null,'rohan_mehta',3,'This is exactly where the school buses stop. Hope the tree authority comes before the weekend.'),
 ('powai',2,null,'amit_desai',10,'I''ve also called the ward office about it.'),
 ('goregaon',1,null,'sameer_kadam',30,'Can confirm, it''s pitch dark after the bus stop.'),
 ('goregaon',2,null,'faisal_ansari',260,'Lights are back on, walked there last night.'),
 ('lajpat',1,null,'ritika_malhotra',2,'This is happening in Amar Colony too. With this smog it''s unbearable.'),
 ('lajpat',2,null,'rahul_verma',6,'Open burning is banned under GRAP right now. The shops should get a proper covered bin.'),
 ('lajpat',3,2,'kavya_sharma',8,'Yes, I''ve mentioned GRAP in the complaint. Opening the MCD portal now.'),
 ('lajpat',4,null,'nikhil_gupta',30,'Supported. My father has asthma and we live two lanes away.'),
 ('lajpat',5,null,'vikram_singh',60,'Saw it again last night around 11 pm.'),
 ('mayurvihar',1,null,'sunita_bhatt',30,'Pocket 2 has this problem every winter. The whole line needs desilting, not just the manhole.'),
 ('mayurvihar',2,null,'ritika_malhotra',200,'Still overflowing. Kids walk through this to the park.'),
 ('mayurvihar',3,2,'vikram_singh',530,'It''s well past the date they gave. I''m escalating it to CPGRAMS from here.'),
 ('mayurvihar',4,null,'rahul_verma',545,'Good move. A friend''s lane got fixed only after a CPGRAMS complaint.'),
 ('karolbagh',1,null,'nikhil_gupta',6,'Weekends are worse. It took me 25 minutes to cross that stretch.'),
 ('dwarka',1,null,'gaurav_chauhan',20,'Very unsafe for anyone coming out of the metro late.'),
 ('dwarka',2,1,'ritika_malhotra',100,'Two poles fixed today, the rest are still off.'),
 ('dwarka',3,null,'kavya_sharma',240,'All lights working now. Thanks for following up!'),
 ('ito',1,null,'rahul_verma',2,'A traffic constable was managing it by hand around 6 pm, but it was chaos before that.'),
 ('rohini',1,null,'vikram_singh',10,'Sector 8 also has had low pressure since Monday.'),
 ('rohini',2,null,'nikhil_gupta',40,'The tanker came once yesterday, not enough for the whole pocket.'),
 ('gurugram',1,null,'rahul_verma',15,'That service lane is a nightmare at night, no lights either.'),
 ('silkboard',1,null,'varun_menon',3,'Silk Board is always a mess but this ramp is dangerous now. Saw a scooter fall yesterday.'),
 ('silkboard',2,null,'arjun_nair',6,'Added support. It was patched in August and it''s all gone after the October rains.'),
 ('silkboard',3,null,'meera_pillai',20,'Please also mention the water stagnation, the potholes are hidden when it rains.'),
 ('silkboard',4,3,'harish_gowda',24,'Added it in the complaint. The ward engineer replied on Sahaaya, updating the status now.'),
 ('silkboard',5,null,'karthik_rao',80,'No work started yet as of this evening.'),
 ('bellandur',1,null,'divya_hegde',12,'Two-wheelers are using the main ORR carriageway because the service lane is impossible.'),
 ('bellandur',2,null,'harish_gowda',170,'They filled two tonight, saw the crew around 11 pm.'),
 ('koramangala',1,null,'meera_pillai',5,'This spot keeps coming back. Maybe CCTV or marshals would help.'),
 ('koramangala',2,1,'koramangala5_rwa',30,'We''ve asked the ward office for marshals. Will update here.'),
 ('koramangala',3,null,'arjun_nair',140,'The corner looks great now with the planters. Hope it stays this way.'),
 ('indiranagar',1,null,'karthik_rao',8,'There''s an exposed rod sticking out near the bus stop as well. Careful at night.'),
 ('whitefield',1,null,'varun_menon',30,'Our apartment in Hoodi is getting low pressure, probably because of this.'),
 ('whitefield',2,null,'divya_hegde',200,'Still leaking as of this morning.'),
 ('hebbal',1,null,'harish_gowda',1,'Stuck here for 40 minutes. Total gridlock towards the airport side.'),
 ('marathahalli',1,null,'varun_menon',6,'Someone fell into this drain last year too. It needs a slab urgently.'),
 ('madhapur',1,null,'nazia_qureshi',20,'The Shilparamam side is the worst. Cabs keep swerving.'),
 ('madhapur',2,null,'srinivas_naidu',130,'Night work started. Good.'),
 ('ameerpet',1,null,'sneha_reddy',10,'Metro commuters have to wade through this to get to the stairs.'),
 ('ameerpet',2,1,'abdul_rahman',100,'GHMC team came today and cleared the inlet near the pillar.'),
 ('ameerpet',3,null,'nazia_qureshi',230,'Rained heavily last night and it drained quickly. Big improvement.'),
 ('kphb',1,null,'sneha_reddy',5,'Please don''t drink this without boiling. A friend''s block got it yesterday too.'),
 ('kphb',2,null,'abdul_rahman',20,'Supported. The water board should test it and tell residents what happened.'),
 ('velachery1',1,null,'priya_iyer',2,'Same every year. The drain near the bus terminus is completely choked.'),
 ('velachery1',2,null,'lakshmi_narayanan',5,'Buses were diverted this morning because of this.'),
 ('velachery1',3,null,'ganesh_subramanian',20,'Water is entering the shops now.'),
 ('velachery1',4,3,'deepa_krishnan',26,'GCC said pumps are being deployed. Will update here.'),
 ('velachery1',5,null,'vignesh_kumar',75,'Two pumps working now, it''s slowly going down.'),
 ('velachery2',1,null,'deepa_krishnan',3,'Looks like the same problem as the Vijayanagar junction report, probably the same drain.'),
 ('velachery2',2,null,'priya_iyer',30,'Mosquitoes everywhere now. Supported.'),
 ('velachery3',1,null,'lakshmi_narayanan',8,'Once this is desilted the whole Vijayanagar side might drain faster.'),
 ('velachery4',1,null,'deepa_krishnan',2,'Is anyone helping the elderly residents on 3rd Main? We can bring food packets.'),
 ('velachery4',2,null,'priya_iyer',5,'Supported. Please also call 1913, they prioritise water entering homes.'),
 ('tnagar',1,null,'lakshmi_narayanan',50,'Pedestrians have to walk alongside the buses on Usman Road. Very risky with kids.'),
 ('adyar',1,null,'vignesh_kumar',30,'The smell near the junction is terrible.'),
 ('adyar',2,null,'priya_iyer',300,'Much better now, no sewage on the road this week.'),
 ('gariahat',1,null,'shreya_banerjee',10,'The vat near the market overflows every Monday.'),
 ('parkcircus',1,null,'ananya_das',15,'Had to take a long detour because the car couldn''t cross.'),
 ('parkcircus',2,null,'subhajit_ghosh',400,'Last week''s rain cleared quickly. Good to see.'),
 ('behala',1,null,'shreya_banerjee',12,'The barricades have already narrowed the road and these potholes make it worse.'),
 ('kothrud',1,null,'pooja_joshi',30,'Patched in September, washed away in a month. Needs proper resurfacing.'),
 ('kothrud',2,null,'tejas_patil',60,'Supported. The bus stop side is the worst.'),
 ('fcroad',1,null,'aditya_kulkarni',230,'New blocks look good. Thanks for following up on this.'),
 ('baner',1,null,'aditya_kulkarni',4,'The smoke reaches the Balewadi side too in the evenings.'),
 ('maninagar',1,null,'sanjay_patel',10,'A relative''s society nearby got the same water this morning. Please boil before use.'),
 ('cgroad',1,null,'tanvi_shah',50,'The whole stretch near Swastik was dark on Saturday.'),
 ('jaipur',1,null,'gaurav_chauhan',20,'Supported. My cab hit this patch last week.');

do $$
declare c record;
begin
  for c in
    select dc.*, r.rid, r.created_at as r_at, u.uid,
           (select p.cid from d_comments p where p.k = dc.k and p.n = dc.parent_n) as parent_cid
    from d_comments dc join d_reports r on r.k = dc.k join d_users u on u.username = dc.author
    order by r.created_at + make_interval(secs => (dc.hours_after * 3600)::int)
  loop
    if c.r_at + make_interval(secs => (c.hours_after * 3600)::int) > now() then
      raise exception 'Demo comment % #% would be in the future', c.k, c.n;
    end if;
    insert into public.comments (id, report_id, author_id, parent_id, body, created_at)
    values (c.cid, c.rid, c.uid, c.parent_cid, c.body, c.r_at + make_interval(secs => (c.hours_after * 3600)::int));
  end loop;
end $$;

-- Notifications generated by the triggers above went to demo accounts that
-- nobody can sign in to; drop them.
delete from public.notifications where user_id in (select uid from d_users);

drop table d_comments; drop table d_events; drop table d_reports; drop table d_users;

select
  (select count(*) from auth.users where email like '%@demo.civicsense.test') as demo_users,
  (select count(*) from public.reports r join auth.users u on u.id = r.reporter_id where u.email like '%@demo.civicsense.test') as demo_reports,
  (select count(*) from public.report_supports s join auth.users u on u.id = s.user_id where u.email like '%@demo.civicsense.test') as demo_supports,
  (select count(*) from public.comments c join auth.users u on u.id = c.author_id where u.email like '%@demo.civicsense.test') as demo_comments;
