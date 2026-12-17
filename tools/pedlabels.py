"""Readable menu labels for GTA VI ped model names, used by gen_peds.py.

    a_f_y_aa_touristhipster_swim_mixed_mid_00  ->  Hipster Tourist (Swimwear)
    s_m_x_aa_banktellerhigh_00                  ->  Bank Teller (Upscale)
    g_m_m_polillanegra_ldr_00                   ->  Polilla Negra Leader

Model names are lowercase words run together, so each part is split into words with the vocabulary below, then
reordered by a few rules. LABELS overrides a whole model name; PART_LABELS overrides one part wherever it appears.
Run `python tools/pedlabels.py` to print every label for review.
"""
import re

# Words the run-together parts are split into. Longer words win (the split uses as few words as it can).
WORDS = set("""
active activewear addict agents air airboat airfield airline airplane airport alderney alt ambient ambrosia ammunation
armored art artisanal artist arty assistant athletic attendant attraction attractions bank bar barber barista barnacle
bartender basic basketball beach beachclub beachpop beachwear beauties bell big bigshot bike biker bikini bird bodega
bodyguard bohemian bomb boat booth bouncer bridge bros buyer bum burgershot bus cafe camper captain car caretaker
carsales casual cattle cellerica cemetery chaceys city classic cleaner clipfade clothing club coach coast coastguard
combat concession concierge construction contractor convenience corporate country countryclub crew crime criminal
cross crosstowncutz crowd cuban cyclist daddy dairy dalton daltonisland dancer day daywear deli delivery desk dinner
dirty dirtycops diablo dispatch dive diving dj dock dodos dress driver drenched eccentric electronics elegant elite emt
end entrepreneur environmental equestrian eris ethnic euro events exterior factory fade fancy farm fashion fast
ferry firefighter fishing fitness fleeca flea flight flushers folk food formal franchise frank franks front frontdesk
funeral gabrielwexler gas gasstation gay gen general genmech genmechanic genpop girl gladesmen glam golf golfer
griffith guard gym hanks healthy heavy helicopter helipad high highend hiker hip hiphop hippie hipster hobby home
homeless homeslice hospital host hotel house housekeeper husbands hunters hype ice icecream independent industrial
inner interior international jewelry junkie junkyard keeper kitchen kurts lab landscaper leisure light lighttactical
local locals lodge logging low lpl ltf maintenance mall mansion marbles marina market marshal mature mech mechanic
medical mid migrant milkking money motocross motorcycle mountain mud municipal museum musician mutandis myways navy
newager night nightclub nightlife nine1nine nudist nude oceanarium office old oomph operator owner parez park parking
parlour party partywear patients patriots patron pawn pearlhouse peewees perez photographer pilot plastic police pollo
pollodiablo poor pop postal premium prison prisoner private promoter protestors psychic race raceway racewayambrosia
ranch rancher range ranger raver reception recreational recruit redneck refined rental researcher restaurant retiree
revealing rising rock rural rv rydeme salon sanitation sara sarasunisexsalon scammer scooter scrapyard scuba seafood
security service sexy shabby shirtless shoe shooting shop shopkeeper shopping skate skilled snow snowbird sport sports
speedway sprunk staff starlet station store street streetwear strip stripclub sugar sugarbaby sugardaddy sun
supervisor surf surgery swamp swat swim swinger tactical taco tacobomb taxi techno teller tenders tennis thevault
thrift toll tourist towners tow train trailer truck tweaker twerk uniform unisex unstable urban utilities vacation
vagrant valet vendor vis waffles wait waiting warehouse water weird wealthy wear wetsuit wilderness winery worker
yacht yhotel yoga zoo zookeeper fan vice phony spa wash racer cousin
""".split())

# How some words are shown (others are capitalized).
SHOW = {
    "ammunation": "Ammu-Nation", "burgershot": "Burger Shot", "pollodiablo": "Pollo Diablo", "peewees": "Pee Wee's",
    "chaceys": "Chacey's", "kurts": "Kurt's", "alderneyjoes": "Alderney Joe's", "phils": "Phil's", "hypebeast": "Hypebeast", "hanks": "Hank's", "franks": "Frank's",
    "nine1nine": "919", "crosstowncutz": "Crosstown Cutz", "tacobomb": "Taco Bomb", "yhotel": "Y Hotel",
    "milkking": "Milk King", "gabrielwexler": "Gabriel Wexler", "sarasunisexsalon": "Sara's Unisex Salon",
    "pearlhouse": "Pearl House", "clipfade": "Clip & Fade", "rydeme": "RydeMe", "thevault": "The Vault",
    "daltonisland": "Dalton Island", "racewayambrosia": "Ambrosia Raceway", "emt": "EMT", "dj": "DJ", "rv": "RV",
    "swat": "SWAT", "lpl": "LPL", "ltf": "LTF", "hiphop": "Hip-Hop", "bigshot": "Big Shot", "sugardaddy": "Sugar Daddy",
    "sugarbaby": "Sugar Baby", "newager": "New Ager", "genmech": "Mechanic", "genmechanic": "Mechanic",
    "frontdesk": "Front Desk", "countryclub": "Country Club", "carsales": "Car Sales", "icecream": "Ice Cream",
    "beachclub": "Beach Club", "gasstation": "Gas Station", "coastguard": "Coast Guard", "stripclub": "Strip Club",
    "lighttactical": "Light Tactical", "highend": "High-end", "snowbird": "Snowbird", "streetwear": "Streetwear",
    "dirtycops": "Dirty Cop", "myways": "My Ways", "dodos": "Dodos", "eris": "Eris", "beachpop": "Beach",
}

# Whole parts with a hand-made label.
PART_LABELS = {
    # ambient
    "genpop": "Local", "touristhigh": "Wealthy Tourist", "plasticsurgery": "Plastic Surgery Fan",
    "nudisthippie": "Hippie Nudist", "localbeachpop": "Beach Local", "touristbeachpop": "Beach Tourist",
    "flushers": "Flusher", "gladesmen": "Gladesman", "househusbands": "House Husband",
    "internationalbros": "International Bro", "environmentalprotestors": "Environmental Protestor",
    "hospitalpatients": "Hospital Patient", "recreationalhunters": "Hunter", "scooterbros": "Scooter Bro",
    "nudistunstablerevealing": "Unstable Nudist", "watersportslocals": "Water Sports Local",
    "genpoptowners": "Townie", "townersstreet": "Townie (Street)", "cellericaaddict": "Cellerica Addict",
    "cellericaexecutive": "Cellerica Executive", "cellericamansion": "Cellerica Mansion Resident",
    "cellericarecruit": "Cellerica Recruit", "cellericatenders": "Cellerica Bartender",
    "homelessbeachbum": "Homeless Beach Bum", "homelesseccentric": "Homeless Eccentric",
    "rydemedriver": "RydeMe Driver", "rydemepremiumdriver": "RydeMe Premium Driver",
    "touristglamtwerk": "Glam Twerk Tourist", "touriststreetglamrefined": "Refined Street-Glam Tourist",
    "trucksurf": "Truck Surfer", "racewayambrosia": "Ambrosia Raceway Fan", "griffithranch": "Griffith Ranch Hand",
    "speedwaycrowd": "Speedway Fan", "boatpop": "Boater", "boatowner": "Boat Owner",
    # service
    "policeambient": "Police Officer", "policedispatch": "Police Dispatcher", "policeboat": "Police (Boat)",
    "policebike": "Police (Bike)", "policebeach": "Beach Police", "policehelicopter": "Police Pilot",
    "policeairport": "Airport Police", "policeairporttacticallight": "Airport Police (Tactical)",
    "policelighttactical": "Police (Light Tactical)", "tacticallight": "Tactical Police (Light)",
    "tacticalheavy": "Tactical Police (Heavy)", "firefighteruniform": "Firefighter",
    "firefighterstation": "Firefighter (Station)", "tattooparlour": "Tattoo Artist", "tattoopatron": "Tattoo Customer",
    "prisonguard": "Prison Guard", "guardprison": "Prison Guard", "drivertruck": "Truck Driver",
    "yachtstaff": "Yacht Staff", "attractionstaffzookeeper": "Zookeeper",
    "attractionstaffmaintenance": "Attraction Maintenance", "attractionsstaff": "Attraction Staff",
    "barhipsterstaff": "Hipster Bartender", "baristahipstaff": "Hipster Barista", "barstaffthevault": "The Vault Bartender",
    "bartendergeneralsexy": "Bartender (Sexy)", "bartenderdive": "Dive Bar Bartender", "clubdj": "Club DJ",
    "djbeach": "Beach DJ", "djhiphop": "Hip-Hop DJ", "djtechno": "Techno DJ", "driverbus": "Bus Driver",
    "drivercoachbus": "Coach Driver", "driverferry": "Ferry Driver", "driverprivate": "Private Driver",
    "drivertrain": "Train Driver", "operatorferry": "Ferry Operator", "fastfoodmarbles": "Marbles Fast Food Staff",
    "frankswaffles": "Frank's Waffles Staff", "hankswafflesstaff": "Hank's Waffles Staff", "homeslice": "Homeslice Staff",
    "tacobomb": "Taco Bomb Staff", "milkking": "Milk King Staff", "peeweesstaff": "Pee Wee's Staff",
    "fleecabankteller": "Fleeca Bank Teller", "golfercaddy": "Golf Caddy", "labresearcher": "Lab Researcher",
    "lplsecurity": "LPL Security", "ltf": "LTF Agent", "mutandis": "Mutandis Agent", "navycasual": "Navy (Casual)",
    "navycombat": "Navy (Combat)", "navypilot": "Navy Pilot", "navydressuniform": "Navy (Dress Uniform)",
    "musicianrock": "Rock Musician", "psychic": "Psychic", "waitstaff": "Waiter", "starlet": "Starlet",
    "bikinicarwash": "Bikini Car Wash Worker", "bartendernine1nine": "919 Bartender", "dancernine1nine": "919 Dancer",
    "dancernine1ninecuban": "919 Dancer (Cuban)", "flightschool": "Flight School Instructor",
    "waitingstaffformal": "Waiter (Formal)", "daltonislandhousekeeper": "Dalton Island Housekeeper",
    "stripclubdancers": "Strip Club Dancer", "stripclubbarstaff": "Strip Club Bartender",
    "stripclubdelights": "Strip Club Bouncer", "speedwaystaffhighvis": "Speedway Staff (Hi-Vis)",
    "sprunksecurity": "Sprunk Security", "shopliquor": "Liquor Store Clerk", "shopliquorlow": "Liquor Store Clerk (Budget)",
    "shopelectronicshigh": "Electronics Store Clerk (Upscale)", "shopelectronicslow": "Electronics Store Clerk (Budget)",
    "clothingshoplow": "Clothing Store Clerk (Budget)", "jewelrystorelow": "Jewelry Store Clerk (Budget)",
    "gasstation": "Gas Station Clerk", "pawnshopstafflow": "Pawn Shop Clerk (Budget)",
    "pawnshopstaffmid": "Pawn Shop Clerk (Mid-range)", "delicafe": "Deli Cafe Staff", "migrantworker": "Migrant Worker",
    "farmworkermigrant": "Migrant Farm Worker", "farmworkerdairy": "Dairy Farm Worker", "farmworkerrural": "Farm Worker",
    "factoryworkerskilled": "Skilled Factory Worker", "privatesecurityhighend": "Private Security (High-end)",
    "privatesecurityhigh": "Private Security (Upscale)", "privatesecuritybodyguard": "Bodyguard",
    "securityguardgolfmarshal": "Golf Marshal", "securityguardbank": "Bank Security Guard",
    "securityguardprison": "Prison Security Guard", "securityguardwarehouse": "Warehouse Security Guard",
    "securityguardzoo": "Zoo Security Guard", "officeworkersecurityreception": "Office Security Receptionist",
    "officeworkercasual": "Office Worker (Casual)", "officeworkermid": "Office Worker",
    "oceanariumstaffgeneral": "Oceanarium Staff", "oceanariumstaffwetsuit": "Oceanarium Diver",
    "mansionstaffhousekeeper": "Mansion Housekeeper", "elitecoastguard": "Elite Coast Guard",
    "elitecoastguardheavy": "Elite Coast Guard (Heavy)", "elitecoastguardlight": "Elite Coast Guard (Light)",
    "coastguardboat": "Coast Guard (Boat)", "coastguardtacticalheavy": "Coast Guard (Tactical Heavy)",
    "coastguardtacticallight": "Coast Guard (Tactical Light)", "lightarmoredswat": "SWAT (Light Armor)",
    "armoredswat": "SWAT (Armored)", "armoredtruckdriver": "Armored Truck Driver", "cellerica": "Cellerica Security",
    "kurtsbarber": "Kurt's Barber", "salonparez": "Salon Parez Stylist", "salonperez": "Salon Perez Stylist",
    "salonbelle": "Salon Belle Stylist", "pearlhousesalon": "Pearl House Salon Stylist",
    "sarasunisexsalon": "Sara's Unisex Salon Stylist", "clipfade": "Clip & Fade Barber",
    "crosstowncutz": "Crosstown Cutz Barber", "barnaclebeauties": "Barnacle Beauties Stylist",
    "gabrielwexler": "Gabriel Wexler Staff", "oomph": "Oomph Staff", "shopkeepereris": "Eris Shopkeeper",
    "restaurantstaffhostcasual": "Restaurant Host (Casual)", "restaurantstaffhostformal": "Restaurant Host (Formal)",
    "restaurantstafficecream": "Ice Cream Server", "restaurantstaffruraldinner": "Rural Diner Waiter",
    "restaurantstaffbeachclub": "Beach Club Waiter", "restaurantstaffcasual": "Waiter (Casual)",
    "restaurantstafffancymid": "Waiter (Fancy)", "countryclubstaffbar": "Country Club Bartender",
    "countryclubstaffrestaurant": "Country Club Waiter", "countryclubstaffmaintenance": "Country Club Groundskeeper",
    "hotelstaffbellhigh": "Hotel Bellhop (Upscale)", "hotelstaffbellhip": "Hotel Bellhop (Hip)",
    "hotelstaffbelllow": "Hotel Bellhop (Budget)", "hotelstaffcasual": "Hotel Staff (Casual)",
    "hotelstaffmid": "Hotel Staff", "hotelstaffvalet": "Hotel Valet", "yhotelstaffbell": "Y Hotel Bellhop",
    "yhotelstaffvaletsupervisor": "Y Hotel Valet Supervisor", "yhotelstaffsecurityexterior": "Y Hotel Security (Outside)",
    "yhotelstaffsecurityinterior": "Y Hotel Security (Inside)", "yhotelstaffrestauranthost": "Y Hotel Restaurant Host",
    "gymstaffhigh": "Gym Staff (Upscale)", "gymstaffcasual": "Gym Staff (Casual)",
    "deliverydriverfood": "Food Delivery Driver", "deliverydrivercorporate": "Delivery Driver (Corporate)",
    "deliverydriverindependent": "Delivery Driver (Independent)", "municipalworkerservice": "Municipal Service Worker",
    "landscaperlow": "Landscaper (Budget)", "junkyardstaffrural": "Junkyard Worker",
    "shootinglodgestaff": "Shooting Lodge Staff", "shootingrangeworker": "Shooting Range Worker",
    "shopkeeperseafoodvendor": "Seafood Vendor", "construction": "Construction Worker", "barstaff": "Bartender",
    "barstaffcasual": "Bartender (Casual)", "barstaffevents": "Bartender (Events)", "barstaffformal": "Bartender (Formal)",
    "barstaffmid": "Bartender (Mid-range)", "baristacuban": "Barista (Cuban)", "baristafranchise": "Barista (Chain)",
    "bouncerhigh": "Bouncer (Upscale)", "bouncerlow": "Bouncer (Budget)", "valet": "Valet",
    "dirtycop": "Dirty Cop", "italianmafia": "Italian Mafia", "penthousesecurity": "Penthouse Security",
    "coacartel": "Cartel",
    # ambient, read better by hand
    "activewear": "Activewear", "activewearmature": "Mature Activewear", "activeweartennis": "Tennis Player",
    "beach": "Beachgoer", "beachpop": "Beachgoer", "touristbeachrefined": "Refined Beach Tourist",
    "camperrvpark": "RV Camper", "criminalcity": "City Criminal", "criminalcitycrime": "City Criminal (Crime)",
    "criminalrural": "Rural Criminal", "criminalinnercity": "Inner-City Criminal", "criminalscammer": "Scammer",
    "daywearcountryclubcasual": "Country Club (Casual)", "daywearcountryclubelegant": "Country Club (Elegant)",
    "daywearelegant": "Elegant Daywear", "entrepreneurbohemian": "Bohemian Entrepreneur",
    "entrepreneurbohemianrefined": "Bohemian Entrepreneur (Refined)", "fishing": "Angler",
    "genpopfishing": "Local Angler", "genpopfishingrural": "Rural Angler", "genshopkeeper": "Shopkeeper",
    "genpoppatriots": "Patriot Local", "genpopfitness": "Local Gym-Goer", "fitness": "Gym-Goer",
    "hiphop": "Hip-Hop Fan", "hiphopbeachparty": "Hip-Hop Beach Partier", "hipsterarty": "Arty Hipster",
    "nightlife": "Clubber", "localnightlife": "Local Clubber", "localrefined": "Refined Local",
    "localsexy": "Sexy Local", "localrevealing": "Revealing Local", "motocross": "Motocross Rider",
    "motocrosscity": "City Motocross Rider", "motocrossrace": "Motocross Racer", "motorcycleclassic": "Classic Biker",
    "motorcyclesport": "Sport Biker", "mudpark": "Mud Park Goer", "mudparkparty": "Mud Park Partier",
    "nudistmudpark": "Mud Park Nudist", "nudistsexy": "Nudist (Sexy)", "nudistswingersexy": "Nudist Swinger (Sexy)",
    "pilothobby": "Hobby Pilot", "retireebeachwearparty": "Retiree Beach Partier", "retireeparty": "Party Retiree",
    "ruralsundrenched": "Sun-Drenched Rural", "scubaboat": "Scuba Diver (Boat)", "scubadiving": "Scuba Diver",
    "shopping": "Shopper", "skatewear": "Skater", "trailerpark": "Trailer Park Resident",
    "trailerparkcity": "City Trailer Park Resident", "unstablecity": "Unstable (City)",
    "unstablerural": "Unstable (Rural)", "unstablepop": "Unstable", "vagrantshirtless": "Shirtless Vagrant",
    "wealthymansion": "Mansion Owner", "wealthyoldmoney": "Old Money", "yachtwear": "Yachtie", "yoga": "Yogi",
    "clubgay": "Gay Clubber", "clubgaycasual": "Gay Clubber (Casual)", "corporate": "Corporate Worker",
    "watersportstouristglam": "Glam Water Sports Tourist", "basketball": "Basketball Player",
    "touristgeneral": "Tourist", "localgeneral": "Local",
    # service, read better by hand
    "alderneyjoes": "Alderney Joe's Staff", "ammunationcity": "Ammu-Nation Clerk (City)",
    "ammunationphils": "Ammu-Nation Clerk (Phil's)", "ammunationrural": "Ammu-Nation Clerk (Rural)",
    "delistaffethnic": "Deli Staff (Ethnic)", "delistaffhealthy": "Health Deli Staff",
    "barstafflow": "Bartender (Budget)", "shopkeeperclothingstorefashion": "Fashion Store Shopkeeper",
    "shopkeeperconveniencestorefranchise": "Chain Store Clerk",
    "shopkeeperconveniencestoremarket": "Convenience Store Clerk", "shopkeepercarsales": "Car Salesperson",
    "shopkeepercarsaleshigh": "Car Salesperson (Upscale)", "shopkeepercarsaleslow": "Car Salesperson (Budget)",
    "mutandisagents": "Mutandis Agent",
    "genpopbeachwearweird": "Weird Beach Local", "genpopcountryrural": "Country Local",
}

# Whole model names (without the trailing number) with a hand-made label.
LABELS = {
    "player_story000_00": "Lucia",
    "player_story000_01": "Jason",
    "u_m_m_tower_able": "Able (Tower)",
    "cs_puzzbw_m": "Puzzbw (Man)",
}

AGE = {"y": "Young", "m": "Adult", "o": "Older", "x": ""}
WEALTH = {"low": "Budget", "mid": "", "high": "Wealthy"}
BODY = {"athletic": "Athletic", "heavy": "Heavy", "xxl": "XXL", "mixed": ""}
OUTFIT = {
    "casual": "Casual", "formal": "Formal", "swim": "Swimwear", "nightlife": "Night Out", "sport": "Sporty",
    "sports": "Sporty", "beachpop": "Beachwear", "nude": "Nude", "sexy": "Sexy", "mixed": "", "uniform": "", "beach": "Beachwear",
    "activewear": "Activewear", "partywear": "Partywear", "daywear": "Daywear", "revealing": "Revealing",
}
# Trailing words of a service part that are a grade, not part of the job.
GRADE = {"high": "Upscale", "low": "Budget", "mid": "Mid-range", "hip": "Hip", "highend": "High-end",
         "casual": "Casual", "formal": "Formal", "mall": "Mall", "general": ""}
GANGS = {
    "cashcity": "Cash City", "fap": "FAP", "finalchapter": "Final Chapter", "guardia": "Guardia",
    "kingfishers": "Kingfishers", "koltandassoc": "Kolt & Associates", "m7mara": "M7 Mara",
    "polillanegra": "Polilla Negra", "san4san": "San4San",
}
GANG_ROLE = {"": "Member", "grd": "Guard", "ldr": "Leader", "cooks": "Cook"}
COMPOUND = {"chop": "Chop Shop", "ectsy": "Ecstasy Lab", "grlab": "Grow Lab", "cmush": "Mushroom Farm",
            "wpnex": "Weapons Deal", "drgkp": "Drug Stash"}
FRONT = {"barbw": "Barber", "cigar": "Cigar Shop", "exotc": "Exotic Dancers", "gasme": "Gas Station"}


def split_words(part):
    """Splits a run-together part into vocabulary words, using as few words as it can."""
    n = len(part)
    best = [(0, [])] + [None] * n
    for i in range(1, n + 1):
        for j in range(max(0, i - 30), i):
            if best[j] is None:
                continue
            w = part[j:i]
            known = w in WORDS or w in SHOW
            cost = best[j][0] + (1 if known else 10 * len(w))
            if best[i] is None or cost < best[i][0]:
                best[i] = (cost, best[j][1] + [w])
    return best[n][1]


def show(words):
    return " ".join(SHOW.get(w, w.capitalize()) for w in words if w)


def job_label(part):
    """A service or ambient part, read as words and reordered."""
    if part in PART_LABELS:
        return PART_LABELS[part]
    words = split_words(part)
    grade = ""
    if len(words) > 1 and words[-1] in GRADE:
        grade = GRADE[words.pop()]
    if words and words[0] == "genpop" and len(words) > 1:   # genpop X: X local
        words = words[1:] + ["local"]
    if words and words[0] == "tourist" and len(words) > 1:   # tourist X: X tourist
        words = words[1:] + ["tourist"]
    if words and words[0] == "shopkeeper" and len(words) > 1:  # shopkeeper X: X shopkeeper
        words = words[1:] + ["shopkeeper"]
    if len(words) > 2 and words[-2] == "staff":     # place staff role: place role
        words = words[:-2] + [words[-1]]
    text = show(words)
    return f"{text} ({grade})" if grade else text


def number(name):
    m = re.search(r"_(\d\d)$", name)
    return int(m.group(1)) if m else 0


def label(name):
    """The label of one model, and qualifiers that can tell it apart from others with the same label."""
    base = re.sub(r"_\d\d$", "", name)
    if base in LABELS or name in LABELS:
        return LABELS.get(name) or LABELS[base], []
    p = base.split("_")
    kind = p[0]

    if kind == "cs":
        rest = p[1:]
        if rest[0] in ("lc", "s4s"):
            area = rest.pop(0)
            text = job_label("".join(rest))
            text = ("San4San " + text) if area == "s4s" else text
        elif rest == ["papa", "assistant"]:
            text = "Papa's Assistant"
        elif rest == ["tomas", "cousin"]:
            text = "Tomas's Cousin"
        else:
            text = job_label("".join(rest))
        return text, []

    if kind == "g":
        rest = p[3:]
        if rest[0] == "cmp":
            what = COMPOUND.get(rest[1], rest[1].upper())
            role = "Guard" if rest[2:] == ["grd"] else "Worker"
            return f"Gang {role} ({what})", []
        if rest[0] == "fro":
            return f"Gang Front ({FRONT.get(rest[1], rest[1].upper())})", []
        if rest[0] in GANGS:
            role = GANG_ROLE.get("_".join(rest[1:]), job_label("".join(rest[1:])))
            return f"{GANGS[rest[0]]} {role}", [{"f": "Woman", "m": "Man"}.get(p[1], "")]
        return job_label("".join(rest)), []

    gender, age = p[1], p[2]
    rest = p[3:]
    area = ""
    if rest and len(rest[0]) == 2 and rest[0] not in WORDS:
        area = rest.pop(0)
    quals = [AGE.get(age, "")]

    if kind == "s":
        # Most are one part; a few add outfit, body and wealth parts as ambient peds do.
        if len(rest) >= 4 and rest[-1] in WEALTH:
            job = job_label(rest[0])
            outfit = OUTFIT.get(rest[1], rest[1].capitalize())
            if outfit and outfit.lower() not in job.lower():
                job = with_extra(job, outfit)
        else:
            job = job_label("".join(rest))
        if area not in ("", "aa"):
            quals.insert(0, area.upper())
        return job, quals

    # Ambient: archetype, outfit, body, wealth.
    arch = rest[0] if rest else base
    text = job_label(arch)
    if len(rest) > 1:
        outfit = OUTFIT.get(rest[1])
        if outfit is None:
            outfit = job_label(rest[1])
        if outfit and outfit.lower() not in text.lower() and not (outfit == "Nude" and "Nudist" in text):
            text = with_extra(text, outfit)
    if len(rest) > 2:
        quals.append(BODY.get(rest[2], rest[2].capitalize()))
    if len(rest) > 3:
        quals.append(WEALTH.get(rest[3], ""))
    if area not in ("", "aa"):
        quals.append(area.upper())
    return text, quals


def with_extra(text, extra):
    """Adds qualifiers in brackets, inside the label's own brackets when it has them: Nudist (Older, Budget)."""
    if not extra:
        return text
    if text.endswith(")"):
        return f"{text[:-1]}, {extra})"
    return f"{text} ({extra})"


def unknown_words():
    """Parts the vocabulary can't split cleanly: {chunk: [model names]}. For checking the labels."""
    from gen_peds import read_groups
    found = {}
    for _, models in read_groups():
        for n, _ in models:
            for part in re.sub(r"_\d\d$", "", n).split("_"):
                if part in PART_LABELS or len(part) <= 2 or part.isdigit():
                    continue
                for w in split_words(part):
                    if w not in WORDS and w not in SHOW:
                        found.setdefault(w, []).append(n)
    return found


def labels_for(names):
    """Labels for one menu group, made unique: models sharing a label get their qualifiers, then a number."""
    first = {n: label(n) for n in names}
    out = {}
    by_text = {}
    for n, (text, _) in first.items():
        by_text.setdefault(text, []).append(n)
    for text, group in by_text.items():
        if len(group) == 1:
            out[group[0]] = text
            continue
        # Add the qualifiers that differ within the group, in order, until each label is unique.
        quals = {n: [q for q in first[n][1]] for n in group}
        width = max(len(q) for q in quals.values())
        used = []
        for i in range(width):
            vals = {quals[n][i] if i < len(quals[n]) else "" for n in group}
            if len(vals) > 1:
                used.append(i)
            made = {n: ", ".join(q for k, q in enumerate(quals[n]) if k in used and q) for n in group}
            if len(set(made.values())) == len(group):
                break
        for n in group:
            extra = ", ".join(q for k, q in enumerate(quals[n]) if k in used and q)
            out[n] = with_extra(text, extra)
        # Still the same: number them.
        seen = {}
        for n in sorted(group):
            seen.setdefault(out[n], []).append(n)
        for same in seen.values():
            if len(same) > 1:
                for i, n in enumerate(same, 1):
                    out[n] = f"{out[n]} {i}"
    return out


if __name__ == "__main__":
    import sys
    from pathlib import Path
    root = Path(__file__).resolve().parent.parent
    sys.path.insert(0, str(root / "tools"))
    from gen_peds import read_groups
    for title, models in read_groups():
        print(f"== {title}")
        labels = labels_for([n for n, _ in models])
        for n, _ in sorted(models, key=lambda m: labels[m[0]].lower()):
            print(f"{labels[n]:<52} {n}")
