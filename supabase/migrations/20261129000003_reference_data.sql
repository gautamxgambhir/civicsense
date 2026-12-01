-- =====================================================================
-- CivicSense reference data: categories and the Indian authority registry.
--
-- This is production reference data, not demo content. Contact details are
-- the official public websites / helplines of each body. contact_verified_at
-- is intentionally NULL: an operator must confirm each channel before setting
-- it, and the UI tells citizens to confirm details on the official site.
--
-- No Indian civic body listed here exposes a public complaint-filing API, so
-- every integration is a web_portal or phone channel. Direct API (api/open311)
-- adapters exist in code and can be enabled per authority once access exists.
-- =====================================================================

insert into public.categories (slug, name, description, icon, color, department_type, default_severity, sla_days, keywords, sort_order) values
  ('pothole',               'Pothole',                 'Potholes and craters on roads',                            'construction',   '#F59E0B', 'roads',        'high',   7,  array['pothole','crater','gaddha','road hole'], 10),
  ('road_damage',           'Damaged road / footpath', 'Broken road surface, footpaths, speed breakers, manholes', 'traffic-cone',   '#FB923C', 'roads',        'medium', 14, array['road','footpath','pavement','manhole','speed breaker'], 20),
  ('water_leakage',         'Water leakage',           'Leaking or burst water pipelines',                         'droplets',       '#38BDF8', 'water',        'high',   3,  array['leak','pipeline','burst','water wastage'], 30),
  ('water_supply',          'Water supply',            'No supply, low pressure or contaminated water',            'glass-water',    '#0EA5E9', 'water',        'high',   3,  array['no water','supply','pressure','dirty water','contaminated'], 40),
  ('drainage',              'Drainage & sewage',       'Blocked drains, open manholes, sewage overflow',           'waves',          '#22D3EE', 'drainage',     'high',   5,  array['drain','sewage','gutter','nala','overflow','manhole'], 50),
  ('flooding',              'Waterlogging',            'Waterlogged roads and flooding after rain',                'cloud-rain',     '#60A5FA', 'drainage',     'high',   2,  array['flood','waterlogging','rain','stagnant water'], 60),
  ('waste',                 'Garbage & waste',         'Uncollected garbage, dumping, overflowing bins',           'trash-2',        '#A3E635', 'sanitation',   'medium', 3,  array['garbage','waste','dump','bin','kachra','debris'], 70),
  ('sanitation',            'Public sanitation',       'Public toilets, open urination, dead animals, cleanliness','spray-can',      '#84CC16', 'sanitation',   'medium', 5,  array['toilet','urinal','sanitation','dead animal','cleanliness'], 80),
  ('streetlight',           'Streetlight',             'Streetlights not working or damaged poles',                'lightbulb',      '#FACC15', 'streetlights', 'medium', 7,  array['streetlight','light','lamp','pole','dark'], 90),
  ('signage',               'Road signs & markings',   'Missing or damaged signboards, faded road markings',       'signpost',       '#F472B6', 'traffic',      'low',    21, array['sign','signboard','marking','zebra crossing'], 100),
  ('traffic',               'Traffic & signals',       'Broken traffic signals, illegal parking, congestion points','car', '#EF4444', 'traffic',      'medium', 7,  array['signal','traffic','parking','jam'], 110),
  ('tree_hazard',           'Trees & parks',           'Fallen trees, dangerous branches, park maintenance',       'trees',          '#4ADE80', 'parks',        'medium', 7,  array['tree','branch','park','garden'], 120),
  ('public_infrastructure', 'Public infrastructure',   'Bus stops, benches, public buildings, encroachments',      'landmark',       '#A78BFA', 'general',      'medium', 21, array['bus stop','bench','encroachment','public property','wall'], 130),
  ('other',                 'Other civic issue',       'Anything else that the civic body should know about',      'circle-help',    '#94A3B8', 'general',      'low',    30, array[]::text[], 999)
on conflict (slug) do update set
  name = excluded.name, description = excluded.description, icon = excluded.icon, color = excluded.color,
  department_type = excluded.department_type, default_severity = excluded.default_severity,
  sla_days = excluded.sla_days, keywords = excluded.keywords, sort_order = excluded.sort_order;

insert into public.subcategories (slug, category_slug, name, sort_order) values
  ('pothole_single',      'pothole',       'Single pothole', 10),
  ('pothole_cluster',     'pothole',       'Stretch with many potholes', 20),
  ('road_surface',        'road_damage',   'Broken road surface', 10),
  ('footpath',            'road_damage',   'Damaged or blocked footpath', 20),
  ('manhole_cover',       'road_damage',   'Missing / broken manhole cover', 30),
  ('pipeline_burst',      'water_leakage', 'Burst pipeline', 10),
  ('valve_leak',          'water_leakage', 'Leaking valve or connection', 20),
  ('no_supply',           'water_supply',  'No water supply', 10),
  ('contaminated',        'water_supply',  'Contaminated water', 20),
  ('blocked_drain',       'drainage',      'Blocked drain', 10),
  ('sewage_overflow',     'drainage',      'Sewage overflow', 20),
  ('open_drain',          'drainage',      'Open / uncovered drain', 30),
  ('uncollected',         'waste',         'Garbage not collected', 10),
  ('illegal_dumping',     'waste',         'Illegal dumping / debris', 20),
  ('burning',             'waste',         'Garbage burning', 30),
  ('light_off',           'streetlight',   'Light not working', 10),
  ('pole_damaged',        'streetlight',   'Damaged / leaning pole', 20),
  ('signal_failure',      'traffic',       'Traffic signal not working', 10),
  ('illegal_parking',     'traffic',       'Illegal parking', 20),
  ('fallen_tree',         'tree_hazard',   'Fallen tree', 10),
  ('encroachment',        'public_infrastructure', 'Encroachment on public space', 10),
  ('bus_stop',            'public_infrastructure', 'Damaged bus stop', 20)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Authorities
-- ---------------------------------------------------------------------
insert into public.authorities (slug, name, short_name, level, state, district, cities, jurisdiction_note, website_url, helpline, is_fallback) values
  ('cpgrams', 'Centralised Public Grievance Redress and Monitoring System', 'CPGRAMS', 'national', null, null, '{}',
   'National grievance portal run by DARPG. Grievances are forwarded to the concerned ministry, state or local body. Used when no city-level body is registered for a location.',
   'https://pgportal.gov.in/', null, true),
  ('nhai', 'National Highways Authority of India', 'NHAI', 'national', null, null, '{}',
   'Responsible for National Highways (NH). Used for road defects on roads identified as National Highways.',
   'https://nhai.gov.in/', '1033', false),

  ('mcgm', 'Brihanmumbai Municipal Corporation', 'BMC', 'municipal_corporation', 'Maharashtra', 'Mumbai',
   array['mumbai','greater mumbai','brihanmumbai','bombay','mumbai suburban','mumbai city'],
   'Civic body for Greater Mumbai, including roads, storm water drains, solid waste, water supply and street lighting.',
   'https://portal.mcgm.gov.in/', '1916', false),

  ('mcd', 'Municipal Corporation of Delhi', 'MCD', 'municipal_corporation', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Civic body for most of Delhi. Areas under NDMC or the Delhi Cantonment Board have separate bodies; arterial roads may be under PWD Delhi.',
   'https://mcdonline.nic.in/', '155305', false),
  ('djb', 'Delhi Jal Board', 'DJB', 'state_utility', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Water supply and sewerage for the National Capital Territory of Delhi.',
   'https://delhijalboard.delhi.gov.in/', '1916', false),
  ('delhi-traffic-police', 'Delhi Traffic Police', 'Delhi Traffic Police', 'traffic_police', 'Delhi', null,
   array['delhi','new delhi','north delhi','south delhi','east delhi','west delhi','central delhi','shahdara'],
   'Traffic signals, enforcement and traffic management in Delhi.',
   'https://traffic.delhipolice.gov.in/', null, false),

  ('gba', 'Greater Bengaluru Authority (formerly BBMP)', 'GBA / BBMP', 'municipal_corporation', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Civic administration for Bengaluru: roads, storm water drains, solid waste, street lighting and trees. Water and sewerage are handled by BWSSB.',
   'https://site.bbmp.gov.in/', '1533', false),
  ('bwssb', 'Bangalore Water Supply and Sewerage Board', 'BWSSB', 'state_utility', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Water supply and sewerage for Bengaluru.',
   'https://bwssb.karnataka.gov.in/', '1916', false),
  ('bengaluru-traffic-police', 'Bengaluru Traffic Police', 'BTP', 'traffic_police', 'Karnataka', 'Bengaluru Urban',
   array['bengaluru','bangalore','bengaluru urban','bangalore urban'],
   'Traffic signals, enforcement and traffic management in Bengaluru.',
   'https://btp.karnataka.gov.in/', null, false),

  ('ghmc', 'Greater Hyderabad Municipal Corporation', 'GHMC', 'municipal_corporation', 'Telangana', 'Hyderabad',
   array['hyderabad','secunderabad','greater hyderabad'],
   'Civic body for Greater Hyderabad: roads, drains, sanitation, street lighting.',
   'https://www.ghmc.gov.in/', '155304', false),
  ('hmwssb', 'Hyderabad Metropolitan Water Supply and Sewerage Board', 'HMWSSB', 'state_utility', 'Telangana', 'Hyderabad',
   array['hyderabad','secunderabad','greater hyderabad'],
   'Water supply and sewerage for Hyderabad.',
   'https://www.hyderabadwater.gov.in/', '155313', false),

  ('gcc', 'Greater Chennai Corporation', 'GCC', 'municipal_corporation', 'Tamil Nadu', 'Chennai',
   array['chennai','madras','greater chennai'],
   'Civic body for Chennai: roads, storm water drains, solid waste, street lighting.',
   'https://chennaicorporation.gov.in/', '1913', false),
  ('cmwssb', 'Chennai Metropolitan Water Supply and Sewerage Board', 'Chennai Metrowater', 'state_utility', 'Tamil Nadu', 'Chennai',
   array['chennai','madras','greater chennai'],
   'Water supply and sewerage for Chennai.',
   'https://chennaimetrowater.tn.gov.in/', null, false),

  ('kmc', 'Kolkata Municipal Corporation', 'KMC', 'municipal_corporation', 'West Bengal', 'Kolkata',
   array['kolkata','calcutta'],
   'Civic body for Kolkata, including water supply, drainage, roads and conservancy.',
   'https://www.kmcgov.in/', null, false),

  ('pmc', 'Pune Municipal Corporation', 'PMC', 'municipal_corporation', 'Maharashtra', 'Pune',
   array['pune','poona'],
   'Civic body for Pune city including water supply, roads, drainage and solid waste. Pimpri-Chinchwad has a separate corporation.',
   'https://www.pmc.gov.in/', null, false),

  ('amc', 'Amdavad Municipal Corporation', 'AMC', 'municipal_corporation', 'Gujarat', 'Ahmedabad',
   array['ahmedabad','amdavad'],
   'Civic body for Ahmedabad including water supply, roads, drainage and solid waste.',
   'https://ahmedabadcity.gov.in/', '155303', false)
on conflict (slug) do update set
  name = excluded.name, short_name = excluded.short_name, level = excluded.level, state = excluded.state,
  district = excluded.district, cities = excluded.cities, jurisdiction_note = excluded.jurisdiction_note,
  website_url = excluded.website_url, helpline = excluded.helpline, is_fallback = excluded.is_fallback;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
with dept(authority_slug, name, department_type, handles) as (values
  ('cpgrams', 'Public Grievances', 'general',
     array['pothole','road_damage','water_leakage','water_supply','drainage','flooding','waste','sanitation','streetlight','signage','traffic','tree_hazard','public_infrastructure','other']),
  ('nhai', 'Highway Operations', 'roads', array['pothole','road_damage','signage']),

  -- Municipal corporations that also run water supply
  ('mcgm', 'Roads & Traffic', 'roads', array['pothole','road_damage','signage']),
  ('mcgm', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('mcgm', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('mcgm', 'Hydraulic Engineering (Water Supply)', 'water', array['water_leakage','water_supply']),
  ('mcgm', 'Street Lighting', 'streetlights', array['streetlight']),
  ('mcgm', 'Gardens & Tree Authority', 'parks', array['tree_hazard']),
  ('mcgm', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  ('kmc', 'Roads', 'roads', array['pothole','road_damage','signage']),
  ('kmc', 'Drainage & Sewerage', 'drainage', array['drainage','flooding']),
  ('kmc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('kmc', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('kmc', 'Lighting', 'streetlights', array['streetlight']),
  ('kmc', 'Parks & Squares', 'parks', array['tree_hazard']),
  ('kmc', 'Borough Office', 'general', array['traffic','public_infrastructure','other']),

  ('pmc', 'Road Department', 'roads', array['pothole','road_damage','signage']),
  ('pmc', 'Drainage Department', 'drainage', array['drainage','flooding']),
  ('pmc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('pmc', 'Water Supply Department', 'water', array['water_leakage','water_supply']),
  ('pmc', 'Electrical Department', 'streetlights', array['streetlight']),
  ('pmc', 'Garden Department', 'parks', array['tree_hazard']),
  ('pmc', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  ('amc', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('amc', 'Drainage', 'drainage', array['drainage','flooding']),
  ('amc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('amc', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('amc', 'Light Department', 'streetlights', array['streetlight']),
  ('amc', 'Parks & Gardens', 'parks', array['tree_hazard']),
  ('amc', 'Ward Office', 'general', array['traffic','public_infrastructure','other']),

  -- Municipal corporations with separate water boards
  ('mcd', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('mcd', 'Engineering (Drains)', 'drainage', array['drainage','flooding']),
  ('mcd', 'Department of Environment Management Services', 'sanitation', array['waste','sanitation']),
  ('mcd', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('mcd', 'Horticulture', 'parks', array['tree_hazard']),
  ('mcd', 'Zonal Office', 'general', array['traffic','public_infrastructure','other']),
  ('djb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('djb', 'Sewerage', 'drainage', array['drainage']),
  ('delhi-traffic-police', 'Traffic Management', 'traffic', array['traffic','signage']),

  ('gba', 'Road Infrastructure', 'roads', array['pothole','road_damage','signage']),
  ('gba', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('gba', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('gba', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('gba', 'Forest Cell', 'parks', array['tree_hazard']),
  ('gba', 'Ward Office', 'general', array['public_infrastructure','other']),
  ('bwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('bwssb', 'Sewerage', 'drainage', array['drainage']),
  ('bengaluru-traffic-police', 'Traffic Management', 'traffic', array['traffic','signage']),

  ('ghmc', 'Engineering (Roads)', 'roads', array['pothole','road_damage','signage']),
  ('ghmc', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('ghmc', 'Sanitation', 'sanitation', array['waste','sanitation']),
  ('ghmc', 'Street Lighting', 'streetlights', array['streetlight']),
  ('ghmc', 'Urban Biodiversity', 'parks', array['tree_hazard']),
  ('ghmc', 'Circle Office', 'general', array['traffic','public_infrastructure','other']),
  ('hmwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('hmwssb', 'Sewerage', 'drainage', array['drainage']),

  ('gcc', 'Bus Route Roads & Interior Roads', 'roads', array['pothole','road_damage','signage']),
  ('gcc', 'Storm Water Drains', 'drainage', array['drainage','flooding']),
  ('gcc', 'Solid Waste Management', 'sanitation', array['waste','sanitation']),
  ('gcc', 'Electrical (Street Lighting)', 'streetlights', array['streetlight']),
  ('gcc', 'Parks', 'parks', array['tree_hazard']),
  ('gcc', 'Zonal Office', 'general', array['traffic','public_infrastructure','other']),
  ('cmwssb', 'Water Supply', 'water', array['water_leakage','water_supply']),
  ('cmwssb', 'Sewerage', 'drainage', array['drainage'])
)
insert into public.authority_departments (authority_id, name, department_type, handles_categories)
select a.id, d.name, d.department_type, d.handles
from dept d join public.authorities a on a.slug = d.authority_slug
on conflict (authority_id, name) do update set
  department_type = excluded.department_type, handles_categories = excluded.handles_categories;

-- ---------------------------------------------------------------------
-- Integrations: official channels (no fabricated APIs)
-- ---------------------------------------------------------------------
insert into public.authority_integrations (authority_id, adapter_key, method, label, official_url, required_fields, priority, notes)
select a.id, 'web_portal', 'web_portal', 'Official complaint portal', a.website_url,
       array['name','mobile','location','description'], 10,
       'Citizen files the prepared complaint on the official website and records the reference number in CivicSense.'
from public.authorities a
where a.website_url is not null
  and not exists (select 1 from public.authority_integrations i where i.authority_id = a.id and i.adapter_key = 'web_portal');

insert into public.authority_integrations (authority_id, adapter_key, method, label, official_url, priority, notes)
select a.id, 'phone', 'phone', 'Helpline ' || a.helpline, 'tel:' || a.helpline, 20,
       'Citizen calls the official helpline, reads out the prepared complaint and records the complaint number.'
from public.authorities a
where a.helpline is not null
  and not exists (select 1 from public.authority_integrations i where i.authority_id = a.id and i.adapter_key = 'phone');
