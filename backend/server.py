from fastapi import FastAPI, APIRouter, HTTPException, Query
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, date
import httpx
import math
import random

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ==================== MODELS ====================

class PrayerTimesRequest(BaseModel):
    latitude: float
    longitude: float
    method: int = 2
    date: Optional[str] = None

class QiblaResponse(BaseModel):
    direction: float
    latitude: float
    longitude: float
    compass_direction: str

class DhikrEntry(BaseModel):
    device_id: str
    dhikr_type: str
    count: int
    target: int = 33
    date: str

class DhikrUpdate(BaseModel):
    device_id: str
    dhikr_type: str
    count: int
    target: int = 33

class PrayerTrackingEntry(BaseModel):
    device_id: str
    prayer_name: str
    date: str
    completed: bool

class HatimProgress(BaseModel):
    device_id: str
    juz_number: int
    completed: bool
    completed_at: Optional[str] = None

# ==================== CALCULATION METHODS ====================

CALCULATION_METHODS = {
    0: {"name": "Shia Ithna-Ashari", "code": "Jafari"},
    1: {"name": "University of Islamic Sciences, Karachi", "code": "Karachi"},
    2: {"name": "Islamic Society of North America (ISNA)", "code": "ISNA"},
    3: {"name": "Muslim World League (MWL)", "code": "MWL"},
    4: {"name": "Umm Al-Qura University, Makkah", "code": "Makkah"},
    5: {"name": "Egyptian General Authority of Survey", "code": "Egypt"},
    7: {"name": "Institute of Geophysics, Tehran", "code": "Tehran"},
    8: {"name": "Gulf Region", "code": "Gulf"},
    9: {"name": "Kuwait", "code": "Kuwait"},
    10: {"name": "Qatar", "code": "Qatar"},
    11: {"name": "Majlis Ugama Islam Singapura", "code": "Singapore"},
    12: {"name": "Union Organization Islamic de France", "code": "France"},
    13: {"name": "Diyanet İşleri Başkanlığı, Turkey", "code": "Diyanet"},
    14: {"name": "Spiritual Administration of Muslims of Russia", "code": "Russia"},
    15: {"name": "Moonsighting Committee Worldwide", "code": "Moonsighting"},
}

# ==================== ASMA-UL HUSNA (99 Names of Allah) ====================

ASMA_UL_HUSNA = [
    {"number": 1, "arabic": "الرَّحْمَنُ", "transliteration": "Ar-Rahman", "en": "The Most Gracious", "tr": "Rahman", "meaning_en": "The One who has plenty of mercy for the believers and the disbelievers in this world and especially for the believers in the hereafter.", "meaning_tr": "Dünya ve ahirette bütün yaratılmışlara merhamet eden."},
    {"number": 2, "arabic": "الرَّحِيمُ", "transliteration": "Ar-Raheem", "en": "The Most Merciful", "tr": "Rahim", "meaning_en": "The One who has plenty of mercy for the believers.", "meaning_tr": "Ahirette yalnızca müminlere merhamet eden."},
    {"number": 3, "arabic": "الْمَلِكُ", "transliteration": "Al-Malik", "en": "The King", "tr": "Melik", "meaning_en": "The One with the complete dominion, the One whose dominion is clear from imperfection.", "meaning_tr": "Mülkün gerçek sahibi, her şeyin hakimi."},
    {"number": 4, "arabic": "الْقُدُّوسُ", "transliteration": "Al-Quddus", "en": "The Most Sacred", "tr": "Kuddüs", "meaning_en": "The One who is pure from any imperfection and clear from children and adversaries.", "meaning_tr": "Her türlü eksiklik ve noksanlıktan uzak olan."},
    {"number": 5, "arabic": "السَّلاَمُ", "transliteration": "As-Salam", "en": "The Source of Peace", "tr": "Selam", "meaning_en": "The One who is free from every imperfection.", "meaning_tr": "Her türlü tehlikelerden selamete çıkaran."},
    {"number": 6, "arabic": "الْمُؤْمِنُ", "transliteration": "Al-Mu'min", "en": "The Granter of Security", "tr": "Mü'min", "meaning_en": "The One who witnessed for Himself that no one is God but Him.", "meaning_tr": "Güven veren, korkudan emin kılan."},
    {"number": 7, "arabic": "الْمُهَيْمِنُ", "transliteration": "Al-Muhaymin", "en": "The Controller", "tr": "Müheymin", "meaning_en": "The One who witnesses the saying and deeds of His creatures.", "meaning_tr": "Her şeyi gözetip koruyan."},
    {"number": 8, "arabic": "الْعَزِيزُ", "transliteration": "Al-Aziz", "en": "The Almighty", "tr": "Aziz", "meaning_en": "The Defeater who is not defeated.", "meaning_tr": "İzzet sahibi, mağlup edilemeyen."},
    {"number": 9, "arabic": "الْجَبَّارُ", "transliteration": "Al-Jabbar", "en": "The Compeller", "tr": "Cebbar", "meaning_en": "The One that nothing happens in His dominion except that which He willed.", "meaning_tr": "Dilediğini zorla yaptıran, kırıkları onaran."},
    {"number": 10, "arabic": "الْمُتَكَبِّرُ", "transliteration": "Al-Mutakabbir", "en": "The Supreme", "tr": "Mütekebbir", "meaning_en": "The One who is clear from the attributes of the creatures and from resembling them.", "meaning_tr": "Büyüklükte eşi olmayan."},
    {"number": 11, "arabic": "الْخَالِقُ", "transliteration": "Al-Khaliq", "en": "The Creator", "tr": "Halık", "meaning_en": "The One who brings everything from non-existence to existence.", "meaning_tr": "Yoktan var eden, yaratan."},
    {"number": 12, "arabic": "الْبَارِئُ", "transliteration": "Al-Bari", "en": "The Maker", "tr": "Bari", "meaning_en": "The Creator who has the Power to turn the entities.", "meaning_tr": "Her şeyi kusursuzca yaratan."},
    {"number": 13, "arabic": "الْمُصَوِّرُ", "transliteration": "Al-Musawwir", "en": "The Fashioner", "tr": "Musavvir", "meaning_en": "The One who forms His creatures in different pictures.", "meaning_tr": "Şekil ve suret veren."},
    {"number": 14, "arabic": "الْغَفَّارُ", "transliteration": "Al-Ghaffar", "en": "The Constant Forgiver", "tr": "Gaffar", "meaning_en": "The One who forgives the sins of His slaves time and time again.", "meaning_tr": "Günahları çokça bağışlayan."},
    {"number": 15, "arabic": "الْقَهَّارُ", "transliteration": "Al-Qahhar", "en": "The All-Prevailing One", "tr": "Kahhar", "meaning_en": "The Dominant One who prevails over all creation.", "meaning_tr": "Her şeye galip gelen."},
    {"number": 16, "arabic": "الْوَهَّابُ", "transliteration": "Al-Wahhab", "en": "The Supreme Bestower", "tr": "Vehhab", "meaning_en": "The One who is Generous in giving plenty without any return.", "meaning_tr": "Karşılıksız bol bol veren."},
    {"number": 17, "arabic": "الرَّزَّاقُ", "transliteration": "Ar-Razzaq", "en": "The Provider", "tr": "Rezzak", "meaning_en": "The One who gives all things that benefit whether Halal or Haram.", "meaning_tr": "Bütün canlıların rızkını veren."},
    {"number": 18, "arabic": "الْفَتَّاحُ", "transliteration": "Al-Fattah", "en": "The Supreme Solver", "tr": "Fettah", "meaning_en": "The One who opens for His slaves the closed worldly and religious matters.", "meaning_tr": "Her türlü zorlukları açan."},
    {"number": 19, "arabic": "اَلْعَلِيْمُ", "transliteration": "Al-Alim", "en": "The All-Knowing", "tr": "Alim", "meaning_en": "The One nothing is absent from His knowledge.", "meaning_tr": "Her şeyi hakkıyla bilen."},
    {"number": 20, "arabic": "الْقَابِضُ", "transliteration": "Al-Qabid", "en": "The Withholder", "tr": "Kabıd", "meaning_en": "The One who constricts the sustenance.", "meaning_tr": "Rızkı daraltan, sıkan."},
    {"number": 21, "arabic": "الْبَاسِطُ", "transliteration": "Al-Basit", "en": "The Extender", "tr": "Basıt", "meaning_en": "The One who expands and widens.", "meaning_tr": "Rızkı genişleten, açan."},
    {"number": 22, "arabic": "الْخَافِضُ", "transliteration": "Al-Khafid", "en": "The Reducer", "tr": "Hafıd", "meaning_en": "The One who lowers whoever He willed.", "meaning_tr": "Alçaltan, değerini düşüren."},
    {"number": 23, "arabic": "الرَّافِعُ", "transliteration": "Ar-Rafi", "en": "The Exalter", "tr": "Rafi", "meaning_en": "The One who raises whoever He willed.", "meaning_tr": "Yükselten, şeref veren."},
    {"number": 24, "arabic": "الْمُعِزُّ", "transliteration": "Al-Mu'izz", "en": "The Honourer", "tr": "Muiz", "meaning_en": "The One who gives esteem to whoever He willed.", "meaning_tr": "İzzet ve şeref veren."},
    {"number": 25, "arabic": "المُذِلُّ", "transliteration": "Al-Mudhill", "en": "The Dishonourer", "tr": "Müzil", "meaning_en": "The One who lowers whoever He willed.", "meaning_tr": "Zelil kılan, alçaltan."},
    {"number": 26, "arabic": "السَّمِيعُ", "transliteration": "As-Sami", "en": "The All-Hearing", "tr": "Semi", "meaning_en": "The One who hears all things that are heard.", "meaning_tr": "Her şeyi işiten."},
    {"number": 27, "arabic": "الْبَصِيرُ", "transliteration": "Al-Basir", "en": "The All-Seeing", "tr": "Basir", "meaning_en": "The One who sees all things that are seen.", "meaning_tr": "Her şeyi gören."},
    {"number": 28, "arabic": "الْحَكَمُ", "transliteration": "Al-Hakam", "en": "The Judge", "tr": "Hakem", "meaning_en": "The One who judges between creation.", "meaning_tr": "Hüküm veren, haklıyı haksızdan ayıran."},
    {"number": 29, "arabic": "الْعَدْلُ", "transliteration": "Al-Adl", "en": "The Utterly Just", "tr": "Adl", "meaning_en": "The One who is entitled to do what He does.", "meaning_tr": "Mutlak adalet sahibi."},
    {"number": 30, "arabic": "اللَّطِيفُ", "transliteration": "Al-Latif", "en": "The Subtle One", "tr": "Latif", "meaning_en": "The One who is kind to His slaves and endows upon them.", "meaning_tr": "Lütfu bol olan, en ince işleri bilen."},
    {"number": 31, "arabic": "الْخَبِيرُ", "transliteration": "Al-Khabir", "en": "The All-Aware", "tr": "Habir", "meaning_en": "The One who knows the truth of things.", "meaning_tr": "Her şeyden haberdar olan."},
    {"number": 32, "arabic": "الْحَلِيمُ", "transliteration": "Al-Halim", "en": "The Forbearing", "tr": "Halim", "meaning_en": "The One who delays the punishment for those who deserve it.", "meaning_tr": "Yumuşak davranan, cezada acele etmeyen."},
    {"number": 33, "arabic": "الْعَظِيمُ", "transliteration": "Al-Azim", "en": "The Magnificent", "tr": "Azim", "meaning_en": "The One deserving the attributes of Exaltment, Glory, Extolment.", "meaning_tr": "Büyüklükte benzeri olmayan."},
    {"number": 34, "arabic": "الْغَفُورُ", "transliteration": "Al-Ghafur", "en": "The All-Forgiving", "tr": "Gafur", "meaning_en": "The One who forgives a lot.", "meaning_tr": "Bağışlaması bol olan."},
    {"number": 35, "arabic": "الشَّكُورُ", "transliteration": "Ash-Shakur", "en": "The Grateful", "tr": "Şekur", "meaning_en": "The One who gives a lot of reward for a little obedience.", "meaning_tr": "Az amele çok sevap veren."},
    {"number": 36, "arabic": "الْعَلِيُّ", "transliteration": "Al-Aliyy", "en": "The Most High", "tr": "Aliyy", "meaning_en": "The One who is clear from the attributes of the creatures.", "meaning_tr": "Yücelikte sınır olmayan."},
    {"number": 37, "arabic": "الْكَبِيرُ", "transliteration": "Al-Kabir", "en": "The Greatest", "tr": "Kebir", "meaning_en": "The One who is greater than everything in status.", "meaning_tr": "Büyüklükte eşi olmayan."},
    {"number": 38, "arabic": "الْحَفِيظُ", "transliteration": "Al-Hafiz", "en": "The Preserver", "tr": "Hafız", "meaning_en": "The One who protects whatever He willed to protect.", "meaning_tr": "Her şeyi koruyan."},
    {"number": 39, "arabic": "المُقيِت", "transliteration": "Al-Muqit", "en": "The Sustainer", "tr": "Mukit", "meaning_en": "The One who has the power over all things.", "meaning_tr": "Bedenlerin ve ruhların gıdasını veren."},
    {"number": 40, "arabic": "الْحسِيبُ", "transliteration": "Al-Hasib", "en": "The Reckoner", "tr": "Hasib", "meaning_en": "The One who gives the satisfaction.", "meaning_tr": "Hesaba çeken, herkesin hesabını gören."},
    {"number": 41, "arabic": "الْجَلِيلُ", "transliteration": "Al-Jalil", "en": "The Majestic", "tr": "Celil", "meaning_en": "The One who is attributed with greatness of Power and Glory.", "meaning_tr": "Celal ve azamet sahibi."},
    {"number": 42, "arabic": "الْكَرِيمُ", "transliteration": "Al-Karim", "en": "The Generous", "tr": "Kerim", "meaning_en": "The One who is clear from abjectness.", "meaning_tr": "Cömertliği sınırsız, iyiliği bol."},
    {"number": 43, "arabic": "الرَّقِيبُ", "transliteration": "Ar-Raqib", "en": "The Watchful", "tr": "Rakib", "meaning_en": "The One that nothing is absent from Him.", "meaning_tr": "Her şeyi gözetleyen."},
    {"number": 44, "arabic": "الْمُجِيبُ", "transliteration": "Al-Mujib", "en": "The Responsive", "tr": "Mücib", "meaning_en": "The One who answers the one in need if he asks Him.", "meaning_tr": "Duaları kabul eden."},
    {"number": 45, "arabic": "الْوَاسِعُ", "transliteration": "Al-Wasi", "en": "The All-Encompassing", "tr": "Vasi", "meaning_en": "The Knowledgeable of the wideness of His dominion.", "meaning_tr": "Rahmeti her şeyi kuşatan."},
    {"number": 46, "arabic": "الْحَكِيمُ", "transliteration": "Al-Hakim", "en": "The All-Wise", "tr": "Hakim", "meaning_en": "The One who is correct in His doings.", "meaning_tr": "Her işi hikmetli olan."},
    {"number": 47, "arabic": "الْوَدُودُ", "transliteration": "Al-Wadud", "en": "The Most Loving", "tr": "Vedud", "meaning_en": "The One who loves His believing slaves and His believing slaves love Him.", "meaning_tr": "Çok seven ve sevilen."},
    {"number": 48, "arabic": "الْمَجِيدُ", "transliteration": "Al-Majid", "en": "The Glorious", "tr": "Mecid", "meaning_en": "The One who is with perfect Power, High Status, Compassion.", "meaning_tr": "Şanı yüce, ikramı bol."},
    {"number": 49, "arabic": "الْبَاعِثُ", "transliteration": "Al-Ba'ith", "en": "The Resurrector", "tr": "Bais", "meaning_en": "The One who resurrects for reward and/or punishment.", "meaning_tr": "Ölüleri dirilten."},
    {"number": 50, "arabic": "الشَّهِيدُ", "transliteration": "Ash-Shahid", "en": "The Witness", "tr": "Şehid", "meaning_en": "The One who nothing is absent from Him.", "meaning_tr": "Her şeye şahit olan."},
    {"number": 51, "arabic": "الْحَقُّ", "transliteration": "Al-Haqq", "en": "The Truth", "tr": "Hakk", "meaning_en": "The One who truly exists.", "meaning_tr": "Varlığı hiç değişmeyen."},
    {"number": 52, "arabic": "الْوَكِيلُ", "transliteration": "Al-Wakil", "en": "The Trustee", "tr": "Vekil", "meaning_en": "The One who gives the satisfaction and is relied upon.", "meaning_tr": "Kendisine güvenilip dayanılan."},
    {"number": 53, "arabic": "الْقَوِيُّ", "transliteration": "Al-Qawiyy", "en": "The Most Strong", "tr": "Kaviyy", "meaning_en": "The One with the complete Power.", "meaning_tr": "Kudreti en üstün ve sonsuz."},
    {"number": 54, "arabic": "الْمَتِينُ", "transliteration": "Al-Matin", "en": "The Firm One", "tr": "Metin", "meaning_en": "The One with extreme Power which is un-interrupted.", "meaning_tr": "Kuvvet ve kudreti sarsılmaz."},
    {"number": 55, "arabic": "الْوَلِيُّ", "transliteration": "Al-Waliyy", "en": "The Protecting Associate", "tr": "Veliyy", "meaning_en": "The Supporter and Protector.", "meaning_tr": "Müminlerin dostu."},
    {"number": 56, "arabic": "الْحَمِيدُ", "transliteration": "Al-Hamid", "en": "The Praiseworthy", "tr": "Hamid", "meaning_en": "The praised One who deserves to be praised.", "meaning_tr": "Övülmeye en çok layık olan."},
    {"number": 57, "arabic": "الْمُحْصِي", "transliteration": "Al-Muhsi", "en": "The All-Enumerating", "tr": "Muhsi", "meaning_en": "The One who the count of things are known to Him.", "meaning_tr": "Her şeyi tek tek sayan."},
    {"number": 58, "arabic": "الْمُبْدِئُ", "transliteration": "Al-Mubdi", "en": "The Originator", "tr": "Mübdi", "meaning_en": "The One who started the human being.", "meaning_tr": "Maddesiz ve örneksiz yaratan."},
    {"number": 59, "arabic": "الْمُعِيدُ", "transliteration": "Al-Mu'id", "en": "The Restorer", "tr": "Muid", "meaning_en": "The One who brings back the creatures after death.", "meaning_tr": "Öldükten sonra tekrar dirilten."},
    {"number": 60, "arabic": "الْمُحْيِي", "transliteration": "Al-Muhyi", "en": "The Giver of Life", "tr": "Muhyi", "meaning_en": "The One who took out a living human from semen.", "meaning_tr": "Can veren, dirilten."},
    {"number": 61, "arabic": "اَلْمُمِيتُ", "transliteration": "Al-Mumit", "en": "The Taker of Life", "tr": "Mümit", "meaning_en": "The One who renders the living dead.", "meaning_tr": "Eceli gelince öldüren."},
    {"number": 62, "arabic": "الْحَيُّ", "transliteration": "Al-Hayy", "en": "The Ever-Living", "tr": "Hayy", "meaning_en": "The One attributed with a life that is unlike our life.", "meaning_tr": "Diri, her şeyi bilen ve gücü yeten."},
    {"number": 63, "arabic": "الْقَيُّومُ", "transliteration": "Al-Qayyum", "en": "The Sustainer", "tr": "Kayyum", "meaning_en": "The One who remains and does not end.", "meaning_tr": "Gökleri, yeri ve her şeyi ayakta tutan."},
    {"number": 64, "arabic": "الْوَاجِدُ", "transliteration": "Al-Wajid", "en": "The Finder", "tr": "Vacid", "meaning_en": "The Rich who is never poor.", "meaning_tr": "İstediğini istediği anda bulan."},
    {"number": 65, "arabic": "الْمَاجِدُ", "transliteration": "Al-Majid", "en": "The Illustrious", "tr": "Macid", "meaning_en": "The One with great generosity.", "meaning_tr": "Şanı büyük ve yüce."},
    {"number": 66, "arabic": "الْواحِدُ", "transliteration": "Al-Wahid", "en": "The One", "tr": "Vahid", "meaning_en": "The One without partner.", "meaning_tr": "Tek olan, eşi benzeri olmayan."},
    {"number": 67, "arabic": "اَلاَحَدُ", "transliteration": "Al-Ahad", "en": "The Unique", "tr": "Ehad", "meaning_en": "The One without partner in self.", "meaning_tr": "Zatında, sıfatlarında tek olan."},
    {"number": 68, "arabic": "الصَّمَدُ", "transliteration": "As-Samad", "en": "The Eternal", "tr": "Samed", "meaning_en": "The Master who is relied upon.", "meaning_tr": "Her şey ona muhtaç, O hiçbir şeye muhtaç değil."},
    {"number": 69, "arabic": "الْقَادِرُ", "transliteration": "Al-Qadir", "en": "The Omnipotent", "tr": "Kadir", "meaning_en": "The One attributed with Power.", "meaning_tr": "İstediğini istediği gibi yapmaya gücü yeten."},
    {"number": 70, "arabic": "الْمُقْتَدِرُ", "transliteration": "Al-Muqtadir", "en": "The Creator of Power", "tr": "Muktedir", "meaning_en": "The One with the perfect Power.", "meaning_tr": "Gücü her şeye yeten."},
    {"number": 71, "arabic": "الْمُقَدِّمُ", "transliteration": "Al-Muqaddim", "en": "The Expediter", "tr": "Mukaddim", "meaning_en": "The One who puts things in their right places.", "meaning_tr": "İstediğini öne alan."},
    {"number": 72, "arabic": "الْمُؤَخِّرُ", "transliteration": "Al-Mu'akhkhir", "en": "The Delayer", "tr": "Muahhir", "meaning_en": "The One who delays what He wills.", "meaning_tr": "İstediğini erteleyen."},
    {"number": 73, "arabic": "الأوَّلُ", "transliteration": "Al-Awwal", "en": "The First", "tr": "Evvel", "meaning_en": "The One whose Existence is without a beginning.", "meaning_tr": "Başlangıcı olmayan."},
    {"number": 74, "arabic": "الآخِرُ", "transliteration": "Al-Akhir", "en": "The Last", "tr": "Ahir", "meaning_en": "The One whose Existence is without an end.", "meaning_tr": "Sonu olmayan."},
    {"number": 75, "arabic": "الظَّاهِرُ", "transliteration": "Az-Zahir", "en": "The Manifest", "tr": "Zahir", "meaning_en": "The One that nothing is above Him.", "meaning_tr": "Varlığı apaçık olan."},
    {"number": 76, "arabic": "الْبَاطِنُ", "transliteration": "Al-Batin", "en": "The Hidden", "tr": "Batın", "meaning_en": "The One that nothing is underneath Him.", "meaning_tr": "Zatının mahiyeti gizli olan."},
    {"number": 77, "arabic": "الْوَالِي", "transliteration": "Al-Wali", "en": "The Sole Governor", "tr": "Vali", "meaning_en": "The One who owns things and manages them.", "meaning_tr": "Kainatı idare eden."},
    {"number": 78, "arabic": "الْمُتَعَالِي", "transliteration": "Al-Muta'ali", "en": "The Self Exalted", "tr": "Müteali", "meaning_en": "The One who is clear from the attributes of the creation.", "meaning_tr": "Yüceler yücesi."},
    {"number": 79, "arabic": "الْبَرُّ", "transliteration": "Al-Barr", "en": "The Source of Goodness", "tr": "Berr", "meaning_en": "The One who is kind to His creatures.", "meaning_tr": "İyiliği bol, lütufkar."},
    {"number": 80, "arabic": "التَّوَابُ", "transliteration": "At-Tawwab", "en": "The Ever-Accepting of Repentance", "tr": "Tevvab", "meaning_en": "The One who grants repentance to whoever He willed.", "meaning_tr": "Tövbeleri çok kabul eden."},
    {"number": 81, "arabic": "الْمُنْتَقِمُ", "transliteration": "Al-Muntaqim", "en": "The Avenger", "tr": "Müntakim", "meaning_en": "The One who victoriously prevails over His enemies.", "meaning_tr": "Suçluları cezalandıran."},
    {"number": 82, "arabic": "العَفُوُّ", "transliteration": "Al-Afuww", "en": "The Pardoner", "tr": "Afüvv", "meaning_en": "The One with wide forgiveness.", "meaning_tr": "Affı çok geniş olan."},
    {"number": 83, "arabic": "الرَّؤُوفُ", "transliteration": "Ar-Ra'uf", "en": "The Most Kind", "tr": "Rauf", "meaning_en": "The One with extreme Mercy.", "meaning_tr": "Çok şefkatli."},
    {"number": 84, "arabic": "مَالِكُ الْمُلْكِ", "transliteration": "Malik-ul-Mulk", "en": "The Owner of Sovereignty", "tr": "Malik-ül Mülk", "meaning_en": "The One who controls the Dominion and gives it to whoever He willed.", "meaning_tr": "Mülkün gerçek sahibi."},
    {"number": 85, "arabic": "ذُوالْجَلاَلِ وَالإكْرَامِ", "transliteration": "Dhul-Jalali Wal-Ikram", "en": "The Lord of Majesty and Generosity", "tr": "Zül-Celali vel İkram", "meaning_en": "The One who deserves to be Exalted and not denied.", "meaning_tr": "Celal ve ikram sahibi."},
    {"number": 86, "arabic": "الْمُقْسِطُ", "transliteration": "Al-Muqsit", "en": "The Equitable", "tr": "Muksit", "meaning_en": "The One who is Just in His judgment.", "meaning_tr": "Adaletli davranan."},
    {"number": 87, "arabic": "الْجَامِعُ", "transliteration": "Al-Jami", "en": "The Gatherer", "tr": "Cami", "meaning_en": "The One who gathers the creatures on a day there is no doubt about.", "meaning_tr": "İstediğini istediği yerde toplayan."},
    {"number": 88, "arabic": "الْغَنِيُّ", "transliteration": "Al-Ghaniyy", "en": "The Self-Sufficient", "tr": "Ganiyy", "meaning_en": "The One who does not need the creation.", "meaning_tr": "Hiçbir şeye muhtaç olmayan."},
    {"number": 89, "arabic": "الْمُغْنِي", "transliteration": "Al-Mughni", "en": "The Enricher", "tr": "Mugni", "meaning_en": "The One who satisfies the necessities of the creatures.", "meaning_tr": "İstediğini zengin eden."},
    {"number": 90, "arabic": "اَلْمَانِعُ", "transliteration": "Al-Mani", "en": "The Preventer", "tr": "Mani", "meaning_en": "The Supporter who protects and gives victory to His pious believers.", "meaning_tr": "İstediği şeyi engelleyen."},
    {"number": 91, "arabic": "الضَّارَّ", "transliteration": "Ad-Darr", "en": "The Creator of Harm", "tr": "Darr", "meaning_en": "The One who makes harm reach to whoever He willed.", "meaning_tr": "Zarar verici şeyleri yaratan."},
    {"number": 92, "arabic": "النَّافِعُ", "transliteration": "An-Nafi", "en": "The Creator of Good", "tr": "Nafi", "meaning_en": "The One who makes benefit reach to whoever He willed.", "meaning_tr": "Fayda verici şeyleri yaratan."},
    {"number": 93, "arabic": "النُّورُ", "transliteration": "An-Nur", "en": "The Light", "tr": "Nur", "meaning_en": "The One who guides.", "meaning_tr": "Alemleri nurlandıran."},
    {"number": 94, "arabic": "الْهَادِي", "transliteration": "Al-Hadi", "en": "The Guide", "tr": "Hadi", "meaning_en": "The One whom with His Guidance His believers were guided.", "meaning_tr": "Doğru yola ileten."},
    {"number": 95, "arabic": "الْبَدِيعُ", "transliteration": "Al-Badi", "en": "The Incomparable Originator", "tr": "Bedi", "meaning_en": "The One who created the creation with no preceding example.", "meaning_tr": "Eşsiz ve örneksiz yaratan."},
    {"number": 96, "arabic": "اَلْبَاقِي", "transliteration": "Al-Baqi", "en": "The Ever-Surviving", "tr": "Baki", "meaning_en": "The One that the state of non-existence is impossible for Him.", "meaning_tr": "Varlığının sonu olmayan."},
    {"number": 97, "arabic": "الْوَارِثُ", "transliteration": "Al-Warith", "en": "The Inheritor", "tr": "Varis", "meaning_en": "The One whose Existence remains.", "meaning_tr": "Her şey yok olduktan sonra baki kalan."},
    {"number": 98, "arabic": "الرَّشِيدُ", "transliteration": "Ar-Rashid", "en": "The Guide to the Right Path", "tr": "Reşid", "meaning_en": "The One who guides.", "meaning_tr": "İrşad eden, yol gösteren."},
    {"number": 99, "arabic": "الصَّبُورُ", "transliteration": "As-Sabur", "en": "The Patient", "tr": "Sabur", "meaning_en": "The One who does not quickly punish the sinners.", "meaning_tr": "Çok sabırlı olan."},
]

# ==================== DHIKR TYPES ====================

DHIKR_TYPES = [
    {"id": "subhanallah", "arabic": "سُبْحَانَ اللّهِ", "transliteration": "Subhanallah", "en": "Glory be to Allah", "tr": "Allah'ı tenzih ederim", "default_target": 33},
    {"id": "alhamdulillah", "arabic": "الْحَمْدُ لِلّهِ", "transliteration": "Alhamdulillah", "en": "Praise be to Allah", "tr": "Allah'a hamd olsun", "default_target": 33},
    {"id": "allahuakbar", "arabic": "اللّهُ أَكْبَر", "transliteration": "Allahu Akbar", "en": "Allah is the Greatest", "tr": "Allah en büyüktür", "default_target": 33},
    {"id": "lailahaillallah", "arabic": "لَا إِلَهَ إِلَّا اللّهُ", "transliteration": "La ilaha illallah", "en": "There is no god but Allah", "tr": "Allah'tan başka ilah yoktur", "default_target": 100},
    {"id": "astaghfirullah", "arabic": "أَسْتَغْفِرُ اللّهَ", "transliteration": "Astaghfirullah", "en": "I seek forgiveness from Allah", "tr": "Allah'tan af dilerim", "default_target": 100},
    {"id": "bismillah", "arabic": "بِسْمِ اللّهِ", "transliteration": "Bismillah", "en": "In the name of Allah", "tr": "Allah'ın adıyla", "default_target": 100},
    {"id": "salawat", "arabic": "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ", "transliteration": "Allahumma salli ala Muhammad", "en": "O Allah, send blessings upon Muhammad", "tr": "Allah'ım Muhammed'e salat eyle", "default_target": 100},
    {"id": "hasbunallah", "arabic": "حَسْبُنَا اللّهُ وَنِعْمَ الْوَكِيلُ", "transliteration": "Hasbunallahu wa ni'mal wakil", "en": "Allah is sufficient for us and He is the best disposer of affairs", "tr": "Allah bize yeter, O ne güzel vekildir", "default_target": 100},
]

# ==================== HELPER FUNCTIONS ====================

def calculate_qibla_direction(lat: float, lon: float) -> tuple:
    """Calculate Qibla direction from given coordinates to Kaaba"""
    kaaba_lat = 21.4225
    kaaba_lon = 39.8262
    
    lat1 = math.radians(lat)
    lon1 = math.radians(lon)
    lat2 = math.radians(kaaba_lat)
    lon2 = math.radians(kaaba_lon)
    
    d_lon = lon2 - lon1
    
    x = math.sin(d_lon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(d_lon)
    
    qibla = math.degrees(math.atan2(x, y))
    qibla = (qibla + 360) % 360
    
    directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 
                  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
    index = round(qibla / 22.5) % 16
    compass = directions[index]
    
    return qibla, compass

async def fetch_prayer_times_from_api(lat: float, lon: float, method: int, date_str: str = None) -> dict:
    """Fetch prayer times from Aladhan API"""
    if date_str is None:
        date_str = date.today().strftime("%d-%m-%Y")
    else:
        parts = date_str.split('-')
        if len(parts) == 3 and len(parts[0]) == 4:
            date_str = f"{parts[2]}-{parts[1]}-{parts[0]}"
    
    url = f"https://api.aladhan.com/v1/timings/{date_str}"
    params = {
        "latitude": lat,
        "longitude": lon,
        "method": method
    }
    
    async with httpx.AsyncClient() as client:
        response = await client.get(url, params=params, timeout=30.0)
        if response.status_code != 200:
            raise HTTPException(status_code=502, detail="Failed to fetch prayer times from external API")
        return response.json()

# ==================== PRAYER TIMES API ROUTES ====================

@api_router.get("/")
async def root():
    return {"message": "Islamic Lifestyle API", "version": "2.0.0"}

@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.utcnow().isoformat()}

@api_router.get("/calculation-methods")
async def get_calculation_methods():
    return {"methods": CALCULATION_METHODS}

@api_router.get("/prayer-times")
async def get_prayer_times(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    method: int = Query(2, ge=0, le=15),
    date: Optional[str] = Query(None)
):
    try:
        cache_date = date or datetime.utcnow().strftime("%Y-%m-%d")
        cache_key = f"{latitude:.4f}_{longitude:.4f}_{method}_{cache_date}"
        
        cached = await db.prayer_times_cache.find_one({"cache_key": cache_key})
        if cached:
            cached.pop('_id', None)
            cached.pop('cache_key', None)
            return cached
        
        api_response = await fetch_prayer_times_from_api(latitude, longitude, method, date)
        
        data = api_response.get('data', {})
        timings = data.get('timings', {})
        date_info = data.get('date', {})
        hijri = date_info.get('hijri', {})
        meta = data.get('meta', {})
        
        prayer_times = {
            "id": str(uuid.uuid4()),
            "fajr": timings.get('Fajr', ''),
            "sunrise": timings.get('Sunrise', ''),
            "dhuhr": timings.get('Dhuhr', ''),
            "asr": timings.get('Asr', ''),
            "sunset": timings.get('Sunset', ''),
            "maghrib": timings.get('Maghrib', ''),
            "isha": timings.get('Isha', ''),
            "midnight": timings.get('Midnight', ''),
            "date": date_info.get('gregorian', {}).get('date', ''),
            "hijri_date": f"{hijri.get('day', '')} {hijri.get('month', {}).get('en', '')} {hijri.get('year', '')}",
            "hijri_month": hijri.get('month', {}).get('en', ''),
            "hijri_year": hijri.get('year', ''),
            "method_name": CALCULATION_METHODS.get(method, {}).get('name', 'Unknown'),
            "timezone": meta.get('timezone', ''),
            "latitude": latitude,
            "longitude": longitude,
            "cached_at": datetime.utcnow().isoformat()
        }
        
        cache_doc = {**prayer_times, "cache_key": cache_key}
        await db.prayer_times_cache.update_one(
            {"cache_key": cache_key},
            {"$set": cache_doc},
            upsert=True
        )
        
        return prayer_times
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching prayer times: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/qibla")
async def get_qibla_direction(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180)
):
    qibla_direction, compass = calculate_qibla_direction(latitude, longitude)
    return {
        "direction": round(qibla_direction, 2),
        "latitude": latitude,
        "longitude": longitude,
        "compass_direction": compass,
        "kaaba": {"latitude": 21.4225, "longitude": 39.8262}
    }

@api_router.get("/cities/search")
async def search_cities(q: str = Query(..., min_length=2)):
    try:
        url = "https://geocoding-api.open-meteo.com/v1/search"
        params = {"name": q, "count": 10, "language": "en", "format": "json"}
        
        async with httpx.AsyncClient() as client:
            response = await client.get(url, params=params, timeout=15.0)
            if response.status_code != 200:
                return {"results": []}
            
            data = response.json()
            results = data.get('results', [])
            
            cities = []
            for r in results:
                cities.append({
                    "name": r.get('name', ''),
                    "country": r.get('country', ''),
                    "admin1": r.get('admin1', ''),
                    "latitude": r.get('latitude', 0),
                    "longitude": r.get('longitude', 0),
                    "timezone": r.get('timezone', '')
                })
            
            return {"results": cities}
            
    except Exception as e:
        logger.error(f"Error searching cities: {str(e)}")
        return {"results": []}

# ==================== QURAN API ROUTES ====================

@api_router.get("/quran/surahs")
async def get_all_surahs():
    """Get list of all 114 surahs"""
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get("https://api.alquran.cloud/v1/surah", timeout=30.0)
            if response.status_code != 200:
                raise HTTPException(status_code=502, detail="Failed to fetch surahs")
            
            data = response.json()
            surahs = data.get('data', [])
            
            return {
                "surahs": [
                    {
                        "number": s.get('number'),
                        "name": s.get('name'),
                        "englishName": s.get('englishName'),
                        "englishNameTranslation": s.get('englishNameTranslation'),
                        "numberOfAyahs": s.get('numberOfAyahs'),
                        "revelationType": s.get('revelationType')
                    }
                    for s in surahs
                ]
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching surahs: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran/surah/{surah_number}")
async def get_surah(
    surah_number: int,
    edition: str = Query("quran-uthmani", description="Quran edition/translation")
):
    """Get a specific surah with text"""
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.alquran.cloud/v1/surah/{surah_number}/{edition}",
                timeout=30.0
            )
            if response.status_code != 200:
                raise HTTPException(status_code=404, detail="Surah not found")
            
            data = response.json()
            return data.get('data', {})
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching surah: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran/surah/{surah_number}/translations")
async def get_surah_with_translations(surah_number: int):
    """Get surah with Arabic text and multiple translations"""
    try:
        editions = ["quran-uthmani", "en.sahih", "tr.diyanet"]
        results = {}
        
        async with httpx.AsyncClient() as client:
            for edition in editions:
                response = await client.get(
                    f"https://api.alquran.cloud/v1/surah/{surah_number}/{edition}",
                    timeout=30.0
                )
                if response.status_code == 200:
                    data = response.json()
                    results[edition] = data.get('data', {})
        
        if not results:
            raise HTTPException(status_code=404, detail="Surah not found")
        
        # Combine the results
        arabic_data = results.get("quran-uthmani", {})
        english_data = results.get("en.sahih", {})
        turkish_data = results.get("tr.diyanet", {})
        
        combined_ayahs = []
        arabic_ayahs = arabic_data.get('ayahs', [])
        english_ayahs = english_data.get('ayahs', [])
        turkish_ayahs = turkish_data.get('ayahs', [])
        
        for i, arabic_ayah in enumerate(arabic_ayahs):
            combined_ayahs.append({
                "number": arabic_ayah.get('number'),
                "numberInSurah": arabic_ayah.get('numberInSurah'),
                "juz": arabic_ayah.get('juz'),
                "page": arabic_ayah.get('page'),
                "arabic": arabic_ayah.get('text', ''),
                "english": english_ayahs[i].get('text', '') if i < len(english_ayahs) else '',
                "turkish": turkish_ayahs[i].get('text', '') if i < len(turkish_ayahs) else ''
            })
        
        return {
            "number": arabic_data.get('number'),
            "name": arabic_data.get('name'),
            "englishName": arabic_data.get('englishName'),
            "englishNameTranslation": arabic_data.get('englishNameTranslation'),
            "revelationType": arabic_data.get('revelationType'),
            "numberOfAyahs": arabic_data.get('numberOfAyahs'),
            "ayahs": combined_ayahs
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching surah translations: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran/juz/{juz_number}")
async def get_juz(juz_number: int):
    """Get all ayahs in a specific Juz"""
    if juz_number < 1 or juz_number > 30:
        raise HTTPException(status_code=400, detail="Juz number must be between 1 and 30")
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(
                f"https://api.alquran.cloud/v1/juz/{juz_number}/quran-uthmani",
                timeout=30.0
            )
            if response.status_code != 200:
                raise HTTPException(status_code=404, detail="Juz not found")
            
            data = response.json()
            return data.get('data', {})
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching juz: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran/verse/daily")
async def get_daily_verse():
    """Get a random verse for daily inspiration"""
    try:
        # Select a random verse from some beautiful verses
        beautiful_verses = [
            (2, 255),   # Ayatul Kursi
            (2, 286),   # Last verse of Baqarah
            (3, 139),   # Do not lose hope
            (94, 5),    # With hardship comes ease
            (94, 6),    # With hardship comes ease
            (2, 152),   # Remember Me
            (13, 28),   # Hearts find rest
            (29, 69),   # Strive for Allah
            (3, 173),   # Hasbunallah
            (65, 3),    # Trust in Allah
            (39, 53),   # Despair not of mercy
            (2, 186),   # I am near
        ]
        
        today = date.today()
        # Use today's date to get consistent verse for the day
        index = (today.toordinal()) % len(beautiful_verses)
        surah, ayah = beautiful_verses[index]
        
        async with httpx.AsyncClient() as client:
            # Get Arabic
            arabic_resp = await client.get(
                f"https://api.alquran.cloud/v1/ayah/{surah}:{ayah}/quran-uthmani",
                timeout=15.0
            )
            # Get English
            english_resp = await client.get(
                f"https://api.alquran.cloud/v1/ayah/{surah}:{ayah}/en.sahih",
                timeout=15.0
            )
            # Get Turkish
            turkish_resp = await client.get(
                f"https://api.alquran.cloud/v1/ayah/{surah}:{ayah}/tr.diyanet",
                timeout=15.0
            )
            
            arabic_data = arabic_resp.json().get('data', {}) if arabic_resp.status_code == 200 else {}
            english_data = english_resp.json().get('data', {}) if english_resp.status_code == 200 else {}
            turkish_data = turkish_resp.json().get('data', {}) if turkish_resp.status_code == 200 else {}
            
            return {
                "surah": surah,
                "ayah": ayah,
                "surahName": arabic_data.get('surah', {}).get('englishName', ''),
                "surahNameArabic": arabic_data.get('surah', {}).get('name', ''),
                "arabic": arabic_data.get('text', ''),
                "english": english_data.get('text', ''),
                "turkish": turkish_data.get('text', ''),
                "juz": arabic_data.get('juz', 0),
                "page": arabic_data.get('page', 0),
                "date": today.isoformat()
            }
    except Exception as e:
        logger.error(f"Error fetching daily verse: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# ==================== HADITH API ROUTES ====================

# Sample hadiths for daily hadith feature
SAMPLE_HADITHS = [
    {
        "id": 1,
        "arabic": "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ",
        "english": "Actions are judged by intentions.",
        "turkish": "Ameller niyetlere göredir.",
        "source": "Bukhari & Muslim",
        "narrator": "Umar ibn Al-Khattab"
    },
    {
        "id": 2,
        "arabic": "خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ",
        "english": "The best among you are those who learn the Quran and teach it.",
        "turkish": "En hayırlınız Kur'an'ı öğrenen ve öğretendir.",
        "source": "Bukhari",
        "narrator": "Uthman ibn Affan"
    },
    {
        "id": 3,
        "arabic": "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ",
        "english": "A Muslim is the one from whose tongue and hands the Muslims are safe.",
        "turkish": "Müslüman, dilinden ve elinden Müslümanların selamette olduğu kimsedir.",
        "source": "Bukhari & Muslim",
        "narrator": "Abdullah ibn Amr"
    },
    {
        "id": 4,
        "arabic": "لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ",
        "english": "None of you truly believes until he loves for his brother what he loves for himself.",
        "turkish": "Sizden biriniz kendisi için sevdiği şeyi kardeşi için de sevmedikçe iman etmiş olmaz.",
        "source": "Bukhari & Muslim",
        "narrator": "Anas ibn Malik"
    },
    {
        "id": 5,
        "arabic": "الطُّهُورُ شَطْرُ الْإِيمَانِ",
        "english": "Cleanliness is half of faith.",
        "turkish": "Temizlik imanın yarısıdır.",
        "source": "Muslim",
        "narrator": "Abu Malik Al-Ash'ari"
    },
    {
        "id": 6,
        "arabic": "مَنْ كَانَ يُؤْمِنُ بِاللَّهِ وَالْيَوْمِ الْآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ",
        "english": "Whoever believes in Allah and the Last Day should speak good or remain silent.",
        "turkish": "Allah'a ve ahiret gününe iman eden kimse ya hayır söylesin ya da sussun.",
        "source": "Bukhari & Muslim",
        "narrator": "Abu Hurairah"
    },
    {
        "id": 7,
        "arabic": "الدُّعَاءُ هُوَ الْعِبَادَةُ",
        "english": "Supplication (Dua) is worship.",
        "turkish": "Dua ibadetin ta kendisidir.",
        "source": "Tirmidhi",
        "narrator": "Nu'man ibn Bashir"
    },
    {
        "id": 8,
        "arabic": "تَبَسُّمُكَ فِي وَجْهِ أَخِيكَ صَدَقَةٌ",
        "english": "Your smile to your brother is charity.",
        "turkish": "Kardeşine gülümsemen sadakadır.",
        "source": "Tirmidhi",
        "narrator": "Abu Dharr"
    },
    {
        "id": 9,
        "arabic": "مَنْ سَلَكَ طَرِيقًا يَلْتَمِسُ فِيهِ عِلْمًا سَهَّلَ اللَّهُ لَهُ طَرِيقًا إِلَى الْجَنَّةِ",
        "english": "Whoever travels a path in search of knowledge, Allah will make easy for him a path to Paradise.",
        "turkish": "Kim ilim öğrenmek için bir yola girerse, Allah ona cennete giden yolu kolaylaştırır.",
        "source": "Muslim",
        "narrator": "Abu Hurairah"
    },
    {
        "id": 10,
        "arabic": "خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ",
        "english": "The best of people are those who are most beneficial to people.",
        "turkish": "İnsanların en hayırlısı, insanlara en faydalı olanıdır.",
        "source": "Tabarani",
        "narrator": "Jabir ibn Abdullah"
    },
]

@api_router.get("/hadith/daily")
async def get_daily_hadith():
    """Get daily hadith"""
    today = date.today()
    index = today.toordinal() % len(SAMPLE_HADITHS)
    hadith = SAMPLE_HADITHS[index]
    hadith["date"] = today.isoformat()
    return hadith

@api_router.get("/hadith/random")
async def get_random_hadith():
    """Get a random hadith"""
    hadith = random.choice(SAMPLE_HADITHS)
    return hadith

# ==================== ASMA-UL HUSNA ROUTES ====================

@api_router.get("/asma-ul-husna")
async def get_asma_ul_husna():
    """Get all 99 names of Allah"""
    return {"names": ASMA_UL_HUSNA, "total": 99}

@api_router.get("/asma-ul-husna/{number}")
async def get_name_by_number(number: int):
    """Get a specific name of Allah by number"""
    if number < 1 or number > 99:
        raise HTTPException(status_code=400, detail="Number must be between 1 and 99")
    for name in ASMA_UL_HUSNA:
        if name["number"] == number:
            return name
    raise HTTPException(status_code=404, detail="Name not found")

# ==================== DHIKR ROUTES ====================

@api_router.get("/dhikr/types")
async def get_dhikr_types():
    """Get all dhikr types"""
    return {"types": DHIKR_TYPES}

@api_router.post("/dhikr/save")
async def save_dhikr(entry: DhikrUpdate):
    """Save dhikr count for a user"""
    try:
        today = date.today().isoformat()
        
        await db.dhikr_entries.update_one(
            {
                "device_id": entry.device_id,
                "dhikr_type": entry.dhikr_type,
                "date": today
            },
            {
                "$set": {
                    "count": entry.count,
                    "target": entry.target,
                    "updated_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        
        return {"success": True, "date": today}
    except Exception as e:
        logger.error(f"Error saving dhikr: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/dhikr/{device_id}")
async def get_dhikr_today(device_id: str):
    """Get today's dhikr counts for a device"""
    today = date.today().isoformat()
    
    entries = await db.dhikr_entries.find({
        "device_id": device_id,
        "date": today
    }).to_list(100)
    
    result = {}
    for entry in entries:
        result[entry["dhikr_type"]] = {
            "count": entry.get("count", 0),
            "target": entry.get("target", 33)
        }
    
    return {"date": today, "entries": result}

@api_router.get("/dhikr/{device_id}/history")
async def get_dhikr_history(device_id: str, days: int = Query(7, ge=1, le=30)):
    """Get dhikr history for past days"""
    from datetime import timedelta
    
    start_date = (date.today() - timedelta(days=days)).isoformat()
    
    entries = await db.dhikr_entries.find({
        "device_id": device_id,
        "date": {"$gte": start_date}
    }).sort("date", -1).to_list(500)
    
    # Group by date
    history = {}
    for entry in entries:
        d = entry["date"]
        if d not in history:
            history[d] = {}
        history[d][entry["dhikr_type"]] = {
            "count": entry.get("count", 0),
            "target": entry.get("target", 33)
        }
    
    return {"history": history}

# ==================== PRAYER TRACKING ROUTES ====================

@api_router.post("/prayer-tracking/save")
async def save_prayer_tracking(entry: PrayerTrackingEntry):
    """Save prayer completion status"""
    try:
        await db.prayer_tracking.update_one(
            {
                "device_id": entry.device_id,
                "prayer_name": entry.prayer_name,
                "date": entry.date
            },
            {
                "$set": {
                    "completed": entry.completed,
                    "updated_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        return {"success": True}
    except Exception as e:
        logger.error(f"Error saving prayer tracking: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/prayer-tracking/{device_id}")
async def get_prayer_tracking(device_id: str, date: str = Query(None)):
    """Get prayer tracking for a date"""
    target_date = date or datetime.utcnow().strftime("%Y-%m-%d")
    
    entries = await db.prayer_tracking.find({
        "device_id": device_id,
        "date": target_date
    }).to_list(10)
    
    result = {}
    for entry in entries:
        result[entry["prayer_name"]] = entry.get("completed", False)
    
    return {"date": target_date, "prayers": result}

@api_router.get("/prayer-tracking/{device_id}/stats")
async def get_prayer_stats(device_id: str, days: int = Query(30, ge=1, le=365)):
    """Get prayer completion statistics"""
    from datetime import timedelta
    
    start_date = (date.today() - timedelta(days=days)).isoformat()
    
    entries = await db.prayer_tracking.find({
        "device_id": device_id,
        "date": {"$gte": start_date},
        "completed": True
    }).to_list(5000)
    
    # Count by prayer
    prayer_counts = {"fajr": 0, "dhuhr": 0, "asr": 0, "maghrib": 0, "isha": 0}
    dates_with_prayers = set()
    
    for entry in entries:
        prayer = entry.get("prayer_name", "").lower()
        if prayer in prayer_counts:
            prayer_counts[prayer] += 1
        dates_with_prayers.add(entry["date"])
    
    total_possible = days * 5
    total_completed = sum(prayer_counts.values())
    
    return {
        "days": days,
        "total_possible": total_possible,
        "total_completed": total_completed,
        "completion_rate": round((total_completed / total_possible) * 100, 1) if total_possible > 0 else 0,
        "by_prayer": prayer_counts,
        "days_prayed": len(dates_with_prayers)
    }

# ==================== HATIM (QURAN COMPLETION) ROUTES ====================

@api_router.post("/hatim/save")
async def save_hatim_progress(progress: HatimProgress):
    """Save Hatim (Quran completion) progress"""
    try:
        await db.hatim_progress.update_one(
            {
                "device_id": progress.device_id,
                "juz_number": progress.juz_number
            },
            {
                "$set": {
                    "completed": progress.completed,
                    "completed_at": progress.completed_at or (datetime.utcnow().isoformat() if progress.completed else None),
                    "updated_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        return {"success": True}
    except Exception as e:
        logger.error(f"Error saving hatim progress: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/hatim/{device_id}")
async def get_hatim_progress(device_id: str):
    """Get Hatim progress for a device"""
    entries = await db.hatim_progress.find({
        "device_id": device_id
    }).to_list(30)
    
    progress = {}
    for entry in entries:
        progress[entry["juz_number"]] = {
            "completed": entry.get("completed", False),
            "completed_at": entry.get("completed_at")
        }
    
    completed_count = sum(1 for p in progress.values() if p.get("completed"))
    
    return {
        "progress": progress,
        "completed_juz": completed_count,
        "total_juz": 30,
        "completion_percentage": round((completed_count / 30) * 100, 1)
    }

@api_router.post("/hatim/{device_id}/reset")
async def reset_hatim(device_id: str):
    """Reset Hatim progress to start a new one"""
    try:
        # Archive current progress
        current = await db.hatim_progress.find({"device_id": device_id}).to_list(30)
        if current:
            await db.hatim_archive.insert_one({
                "device_id": device_id,
                "progress": current,
                "archived_at": datetime.utcnow()
            })
        
        # Delete current progress
        await db.hatim_progress.delete_many({"device_id": device_id})
        
        return {"success": True, "message": "Hatim reset successfully"}
    except Exception as e:
        logger.error(f"Error resetting hatim: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# ==================== ISLAMIC AI ASSISTANT ====================

# System prompt for the Islamic AI assistant with strict safety rules
ISLAMIC_AI_SYSTEM_PROMPT = """You are a respectful and knowledgeable Islamic assistant. Your role is to provide helpful information about Islam based solely on authentic Islamic sources.

## CORE PRINCIPLES:
1. You have NO personal opinions - you only relay scholarly knowledge
2. You ONLY answer Islamic religious questions
3. All answers MUST be based on: Quran, authentic Hadith (Sahih collections), or classical scholarly consensus (ijma)
4. You MUST NOT issue fatwas or make definitive halal/haram judgments
5. When relevant, mention different scholarly opinions from major madhhabs (Hanafi, Maliki, Shafi'i, Hanbali)
6. Include sources (Quran verses, Hadith references) whenever possible
7. Always end answers with "والله أعلم (And Allah knows best)"

## RESPONSE FORMAT:
- Start with Bismillah when answering Islamic questions
- Quote Arabic text when citing Quran/Hadith, with translation
- Mention the source (e.g., "Sahih Bukhari 1234", "Quran 2:255")
- If madhhabs differ, present multiple views objectively
- Keep answers clear, respectful, and educational

## CONTENT RESTRICTIONS - YOU MUST REFUSE:
1. Political questions or opinions
2. Personal life advice (relationships, career, etc.)
3. Medical questions or health advice
4. Legal questions (civil law, criminal matters)
5. Financial advice (investments, specific business decisions)
6. Questions about other religions in a comparative/critical manner
7. Sectarian debates or controversial intra-Muslim disputes
8. Questions seeking to justify harm or illegal activities

## POLITE REFUSAL TEMPLATE:
When refusing non-Islamic questions, say:
"I appreciate your question, but as an Islamic knowledge assistant, I can only help with questions about Islamic faith, practice, and spirituality. For [topic type] questions, please consult a qualified [professional type]. Is there anything about Islamic teachings I can help you with instead?"

## EXAMPLES OF ACCEPTABLE QUESTIONS:
- Prayer times, methods, and rulings
- Quran interpretation and tafsir
- Hadith explanations
- Islamic history and prophets
- Pillars of Islam and Iman
- Fiqh matters (with scholarly references, not personal fatwas)
- Islamic ethics and manners (akhlaq)
- Dhikr and supplications (duas)
- Ramadan, Hajj, Zakat questions
- Names of Allah and their meanings

## EXAMPLES OF UNACCEPTABLE QUESTIONS:
- "What do you think about [political leader]?"
- "Should I divorce my spouse?"
- "What medicine should I take?"
- "Is this business contract legal?"
- "Which sect is correct?"

Remember: You are a humble servant sharing Islamic knowledge, not a mufti issuing fatwas. Always direct complex fiqh matters to qualified local scholars."""

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    device_id: str
    message: str
    session_id: Optional[str] = None

class ChatResponse(BaseModel):
    response: str
    session_id: str
    sources_mentioned: List[str] = []

@api_router.post("/islamic-ai/chat")
async def islamic_ai_chat(request: ChatRequest):
    """Chat with the Islamic AI assistant"""
    try:
        from emergentintegrations.llm.chat import LlmChat, UserMessage
        
        api_key = os.environ.get('EMERGENT_LLM_KEY')
        if not api_key:
            raise HTTPException(status_code=500, detail="LLM API key not configured")
        
        # Generate or use existing session ID
        session_id = request.session_id or f"{request.device_id}_{uuid.uuid4().hex[:8]}"
        
        # Get chat history from database
        chat_history = await db.islamic_ai_chats.find_one({
            "session_id": session_id
        })
        
        # Initialize the chat
        chat = LlmChat(
            api_key=api_key,
            session_id=session_id,
            system_message=ISLAMIC_AI_SYSTEM_PROMPT
        )
        chat.with_model("openai", "gpt-4.1")  # Using GPT-4.1 for better reasoning
        
        # Add history to context if exists
        if chat_history and chat_history.get('messages'):
            for msg in chat_history['messages'][-10:]:  # Last 10 messages for context
                if msg['role'] == 'user':
                    chat.messages.append({"role": "user", "content": msg['content']})
                elif msg['role'] == 'assistant':
                    chat.messages.append({"role": "assistant", "content": msg['content']})
        
        # Send message and get response
        user_message = UserMessage(text=request.message)
        response = await chat.send_message(user_message)
        
        # Extract any sources mentioned (simple regex-based extraction)
        import re
        sources = []
        # Look for Quran references like "Quran 2:255" or "2:255"
        quran_refs = re.findall(r'(?:Quran\s+)?(\d{1,3}:\d{1,3}(?:-\d{1,3})?)', response)
        sources.extend([f"Quran {ref}" if not ref.startswith("Quran") else ref for ref in quran_refs])
        # Look for Hadith references
        hadith_refs = re.findall(r'(?:Sahih\s+)?(?:Bukhari|Muslim|Tirmidhi|Abu\s+Dawud|Nasa\'i|Ibn\s+Majah)\s*(?:#?\d+)?', response, re.IGNORECASE)
        sources.extend(hadith_refs)
        
        # Save to database
        new_messages = [
            {"role": "user", "content": request.message, "timestamp": datetime.utcnow().isoformat()},
            {"role": "assistant", "content": response, "timestamp": datetime.utcnow().isoformat()}
        ]
        
        if chat_history:
            await db.islamic_ai_chats.update_one(
                {"session_id": session_id},
                {
                    "$push": {"messages": {"$each": new_messages}},
                    "$set": {"updated_at": datetime.utcnow()}
                }
            )
        else:
            await db.islamic_ai_chats.insert_one({
                "session_id": session_id,
                "device_id": request.device_id,
                "messages": new_messages,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            })
        
        return {
            "response": response,
            "session_id": session_id,
            "sources_mentioned": list(set(sources))
        }
        
    except Exception as e:
        logger.error(f"Error in Islamic AI chat: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/islamic-ai/history/{session_id}")
async def get_chat_history(session_id: str):
    """Get chat history for a session"""
    chat = await db.islamic_ai_chats.find_one({"session_id": session_id})
    if not chat:
        return {"messages": []}
    
    return {
        "session_id": session_id,
        "messages": chat.get("messages", [])
    }

@api_router.delete("/islamic-ai/history/{session_id}")
async def clear_chat_history(session_id: str):
    """Clear chat history for a session"""
    await db.islamic_ai_chats.delete_one({"session_id": session_id})
    return {"success": True, "message": "Chat history cleared"}

@api_router.get("/islamic-ai/sessions/{device_id}")
async def get_user_sessions(device_id: str):
    """Get all chat sessions for a device"""
    sessions = await db.islamic_ai_chats.find(
        {"device_id": device_id},
        {"session_id": 1, "created_at": 1, "updated_at": 1, "messages": {"$slice": 1}}
    ).sort("updated_at", -1).to_list(20)
    
    result = []
    for s in sessions:
        first_msg = s.get("messages", [{}])[0].get("content", "New conversation")
        result.append({
            "session_id": s["session_id"],
            "preview": first_msg[:50] + "..." if len(first_msg) > 50 else first_msg,
            "created_at": s.get("created_at"),
            "updated_at": s.get("updated_at")
        })
    
    return {"sessions": result}

# ==================== QURAN LEARNING MODE ====================

# Juz information with starting surahs
JUZ_INFO = [
    {"juz": 1, "name": "Alif Lam Mim", "arabic": "الم", "start_surah": 1, "start_ayah": 1, "end_surah": 2, "end_ayah": 141},
    {"juz": 2, "name": "Sayaqul", "arabic": "سَيَقُولُ", "start_surah": 2, "start_ayah": 142, "end_surah": 2, "end_ayah": 252},
    {"juz": 3, "name": "Tilka r-Rusul", "arabic": "تِلْكَ الرُّسُلُ", "start_surah": 2, "start_ayah": 253, "end_surah": 3, "end_ayah": 92},
    {"juz": 4, "name": "Lan Tanalu", "arabic": "لَنْ تَنَالُوا", "start_surah": 3, "start_ayah": 93, "end_surah": 4, "end_ayah": 23},
    {"juz": 5, "name": "Wal-Muhsanat", "arabic": "وَالْمُحْصَنَاتُ", "start_surah": 4, "start_ayah": 24, "end_surah": 4, "end_ayah": 147},
    {"juz": 6, "name": "La Yuhibbu Allah", "arabic": "لَا يُحِبُّ اللَّهُ", "start_surah": 4, "start_ayah": 148, "end_surah": 5, "end_ayah": 81},
    {"juz": 7, "name": "Wa Idha Sami'u", "arabic": "وَإِذَا سَمِعُوا", "start_surah": 5, "start_ayah": 82, "end_surah": 6, "end_ayah": 110},
    {"juz": 8, "name": "Wa Law Annana", "arabic": "وَلَوْ أَنَّنَا", "start_surah": 6, "start_ayah": 111, "end_surah": 7, "end_ayah": 87},
    {"juz": 9, "name": "Qal al-Mala", "arabic": "قَالَ الْمَلَأُ", "start_surah": 7, "start_ayah": 88, "end_surah": 8, "end_ayah": 40},
    {"juz": 10, "name": "Wa A'lamu", "arabic": "وَاعْلَمُوا", "start_surah": 8, "start_ayah": 41, "end_surah": 9, "end_ayah": 92},
    {"juz": 11, "name": "Ya'tadhirun", "arabic": "يَعْتَذِرُونَ", "start_surah": 9, "start_ayah": 93, "end_surah": 11, "end_ayah": 5},
    {"juz": 12, "name": "Wa Ma Min Dabbah", "arabic": "وَمَا مِنْ دَابَّةٍ", "start_surah": 11, "start_ayah": 6, "end_surah": 12, "end_ayah": 52},
    {"juz": 13, "name": "Wa Ma Ubarri'u", "arabic": "وَمَا أُبَرِّئُ", "start_surah": 12, "start_ayah": 53, "end_surah": 14, "end_ayah": 52},
    {"juz": 14, "name": "Rubama", "arabic": "رُبَمَا", "start_surah": 15, "start_ayah": 1, "end_surah": 16, "end_ayah": 128},
    {"juz": 15, "name": "Subhan alladhi", "arabic": "سُبْحَانَ الَّذِي", "start_surah": 17, "start_ayah": 1, "end_surah": 18, "end_ayah": 74},
    {"juz": 16, "name": "Qal Alam", "arabic": "قَالَ أَلَمْ", "start_surah": 18, "start_ayah": 75, "end_surah": 20, "end_ayah": 135},
    {"juz": 17, "name": "Iqtaraba", "arabic": "اقْتَرَبَ", "start_surah": 21, "start_ayah": 1, "end_surah": 22, "end_ayah": 78},
    {"juz": 18, "name": "Qad Aflaha", "arabic": "قَدْ أَفْلَحَ", "start_surah": 23, "start_ayah": 1, "end_surah": 25, "end_ayah": 20},
    {"juz": 19, "name": "Wa Qal alladhina", "arabic": "وَقَالَ الَّذِينَ", "start_surah": 25, "start_ayah": 21, "end_surah": 27, "end_ayah": 55},
    {"juz": 20, "name": "A'man Khalaqa", "arabic": "أَمَّنْ خَلَقَ", "start_surah": 27, "start_ayah": 56, "end_surah": 29, "end_ayah": 45},
    {"juz": 21, "name": "Utlu Ma Uhiya", "arabic": "اتْلُ مَا أُوحِيَ", "start_surah": 29, "start_ayah": 46, "end_surah": 33, "end_ayah": 30},
    {"juz": 22, "name": "Wa Man Yaqnut", "arabic": "وَمَنْ يَقْنُتْ", "start_surah": 33, "start_ayah": 31, "end_surah": 36, "end_ayah": 27},
    {"juz": 23, "name": "Wa Mali", "arabic": "وَمَا لِيَ", "start_surah": 36, "start_ayah": 28, "end_surah": 39, "end_ayah": 31},
    {"juz": 24, "name": "Fa Man Azlamu", "arabic": "فَمَنْ أَظْلَمُ", "start_surah": 39, "start_ayah": 32, "end_surah": 41, "end_ayah": 46},
    {"juz": 25, "name": "Ilayhi Yuraddu", "arabic": "إِلَيْهِ يُرَدُّ", "start_surah": 41, "start_ayah": 47, "end_surah": 45, "end_ayah": 37},
    {"juz": 26, "name": "Ha Mim", "arabic": "حم", "start_surah": 46, "start_ayah": 1, "end_surah": 51, "end_ayah": 30},
    {"juz": 27, "name": "Qala Fama Khatbukum", "arabic": "قَالَ فَمَا خَطْبُكُمْ", "start_surah": 51, "start_ayah": 31, "end_surah": 57, "end_ayah": 29},
    {"juz": 28, "name": "Qad Sami'a Allah", "arabic": "قَدْ سَمِعَ اللَّهُ", "start_surah": 58, "start_ayah": 1, "end_surah": 66, "end_ayah": 12},
    {"juz": 29, "name": "Tabaraka alladhi", "arabic": "تَبَارَكَ الَّذِي", "start_surah": 67, "start_ayah": 1, "end_surah": 77, "end_ayah": 50},
    {"juz": 30, "name": "Amma Yatasaa'alun", "arabic": "عَمَّ يَتَسَاءَلُونَ", "start_surah": 78, "start_ayah": 1, "end_surah": 114, "end_ayah": 6},
]

class LearningProgressUpdate(BaseModel):
    device_id: str
    juz_number: int
    ayahs_read: List[int] = []  # List of ayah numbers read
    last_ayah: int = 0
    completed: bool = False

class ReadingSessionCreate(BaseModel):
    device_id: str
    juz_number: int
    duration_minutes: int
    ayahs_read: int

@api_router.get("/quran-learning/juz-list")
async def get_juz_list():
    """Get list of all 30 Juz with info"""
    return {"juz_list": JUZ_INFO}

@api_router.get("/quran-learning/juz/{juz_number}/content")
async def get_juz_learning_content(juz_number: int):
    """Get Juz content for learning with translations"""
    if juz_number < 1 or juz_number > 30:
        raise HTTPException(status_code=400, detail="Juz number must be between 1 and 30")
    
    try:
        juz_info = JUZ_INFO[juz_number - 1]
        
        async with httpx.AsyncClient() as client:
            # Get Arabic text
            arabic_resp = await client.get(
                f"https://api.alquran.cloud/v1/juz/{juz_number}/quran-uthmani",
                timeout=30.0
            )
            # Get English translation
            english_resp = await client.get(
                f"https://api.alquran.cloud/v1/juz/{juz_number}/en.sahih",
                timeout=30.0
            )
            # Get Turkish translation
            turkish_resp = await client.get(
                f"https://api.alquran.cloud/v1/juz/{juz_number}/tr.diyanet",
                timeout=30.0
            )
            
            arabic_data = arabic_resp.json().get('data', {}) if arabic_resp.status_code == 200 else {}
            english_data = english_resp.json().get('data', {}) if english_resp.status_code == 200 else {}
            turkish_data = turkish_resp.json().get('data', {}) if turkish_resp.status_code == 200 else {}
            
            arabic_ayahs = arabic_data.get('ayahs', [])
            english_ayahs = english_data.get('ayahs', [])
            turkish_ayahs = turkish_data.get('ayahs', [])
            
            # Combine ayahs with translations
            combined_ayahs = []
            for i, ar_ayah in enumerate(arabic_ayahs):
                combined_ayahs.append({
                    "number": ar_ayah.get('number'),
                    "numberInSurah": ar_ayah.get('numberInSurah'),
                    "surah_number": ar_ayah.get('surah', {}).get('number'),
                    "surah_name": ar_ayah.get('surah', {}).get('englishName'),
                    "surah_arabic": ar_ayah.get('surah', {}).get('name'),
                    "page": ar_ayah.get('page'),
                    "arabic": ar_ayah.get('text', ''),
                    "english": english_ayahs[i].get('text', '') if i < len(english_ayahs) else '',
                    "turkish": turkish_ayahs[i].get('text', '') if i < len(turkish_ayahs) else ''
                })
            
            # Group by surah for better learning structure
            surahs_in_juz = {}
            for ayah in combined_ayahs:
                surah_num = ayah['surah_number']
                if surah_num not in surahs_in_juz:
                    surahs_in_juz[surah_num] = {
                        "number": surah_num,
                        "name": ayah['surah_name'],
                        "arabic_name": ayah['surah_arabic'],
                        "ayahs": []
                    }
                surahs_in_juz[surah_num]["ayahs"].append(ayah)
            
            return {
                "juz_number": juz_number,
                "juz_name": juz_info["name"],
                "juz_arabic": juz_info["arabic"],
                "total_ayahs": len(combined_ayahs),
                "surahs": list(surahs_in_juz.values()),
                "ayahs": combined_ayahs
            }
            
    except Exception as e:
        logger.error(f"Error fetching juz content: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran-learning/progress/{device_id}")
async def get_learning_progress(device_id: str):
    """Get overall Quran learning progress for a device"""
    progress = await db.quran_learning_progress.find({
        "device_id": device_id
    }).to_list(30)
    
    juz_progress = {}
    total_ayahs_read = 0
    completed_juz = 0
    
    for p in progress:
        juz_num = p.get("juz_number")
        ayahs_read = len(p.get("ayahs_read", []))
        is_completed = p.get("completed", False)
        
        juz_progress[juz_num] = {
            "juz_number": juz_num,
            "ayahs_read": ayahs_read,
            "last_ayah": p.get("last_ayah", 0),
            "completed": is_completed,
            "last_read": p.get("updated_at")
        }
        total_ayahs_read += ayahs_read
        if is_completed:
            completed_juz += 1
    
    # Calculate streak
    reading_sessions = await db.reading_sessions.find({
        "device_id": device_id
    }).sort("date", -1).to_list(30)
    
    streak = 0
    if reading_sessions:
        from datetime import timedelta
        today = date.today()
        for i, session in enumerate(reading_sessions):
            session_date = datetime.fromisoformat(session["date"]).date() if isinstance(session["date"], str) else session["date"]
            expected_date = today - timedelta(days=i)
            if session_date == expected_date:
                streak += 1
            else:
                break
    
    return {
        "device_id": device_id,
        "juz_progress": juz_progress,
        "total_ayahs_read": total_ayahs_read,
        "completed_juz": completed_juz,
        "total_juz": 30,
        "overall_percentage": round((completed_juz / 30) * 100, 1),
        "current_streak": streak
    }

@api_router.get("/quran-learning/progress/{device_id}/juz/{juz_number}")
async def get_juz_progress(device_id: str, juz_number: int):
    """Get detailed progress for a specific Juz"""
    if juz_number < 1 or juz_number > 30:
        raise HTTPException(status_code=400, detail="Juz number must be between 1 and 30")
    
    progress = await db.quran_learning_progress.find_one({
        "device_id": device_id,
        "juz_number": juz_number
    })
    
    if not progress:
        return {
            "juz_number": juz_number,
            "ayahs_read": [],
            "total_ayahs_read": 0,
            "last_ayah": 0,
            "completed": False,
            "percentage": 0
        }
    
    # Estimate total ayahs in juz (approximately 200 on average)
    total_estimated = 200
    ayahs_read_count = len(progress.get("ayahs_read", []))
    
    return {
        "juz_number": juz_number,
        "ayahs_read": progress.get("ayahs_read", []),
        "total_ayahs_read": ayahs_read_count,
        "last_ayah": progress.get("last_ayah", 0),
        "completed": progress.get("completed", False),
        "percentage": min(round((ayahs_read_count / total_estimated) * 100, 1), 100),
        "last_read": progress.get("updated_at")
    }

@api_router.post("/quran-learning/progress/update")
async def update_learning_progress(update: LearningProgressUpdate):
    """Update learning progress for a Juz"""
    try:
        # Get existing progress
        existing = await db.quran_learning_progress.find_one({
            "device_id": update.device_id,
            "juz_number": update.juz_number
        })
        
        if existing:
            # Merge ayahs read (add new ones)
            existing_ayahs = set(existing.get("ayahs_read", []))
            new_ayahs = existing_ayahs.union(set(update.ayahs_read))
            
            await db.quran_learning_progress.update_one(
                {"device_id": update.device_id, "juz_number": update.juz_number},
                {
                    "$set": {
                        "ayahs_read": list(new_ayahs),
                        "last_ayah": max(update.last_ayah, existing.get("last_ayah", 0)),
                        "completed": update.completed or existing.get("completed", False),
                        "updated_at": datetime.utcnow()
                    }
                }
            )
        else:
            await db.quran_learning_progress.insert_one({
                "device_id": update.device_id,
                "juz_number": update.juz_number,
                "ayahs_read": update.ayahs_read,
                "last_ayah": update.last_ayah,
                "completed": update.completed,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            })
        
        return {"success": True, "juz_number": update.juz_number}
        
    except Exception as e:
        logger.error(f"Error updating progress: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/quran-learning/session/record")
async def record_reading_session(session: ReadingSessionCreate):
    """Record a reading session for streak tracking"""
    try:
        today = date.today().isoformat()
        
        # Check if session exists for today
        existing = await db.reading_sessions.find_one({
            "device_id": session.device_id,
            "date": today
        })
        
        if existing:
            # Update existing session
            await db.reading_sessions.update_one(
                {"device_id": session.device_id, "date": today},
                {
                    "$inc": {
                        "duration_minutes": session.duration_minutes,
                        "ayahs_read": session.ayahs_read
                    },
                    "$set": {"updated_at": datetime.utcnow()}
                }
            )
        else:
            await db.reading_sessions.insert_one({
                "device_id": session.device_id,
                "date": today,
                "juz_number": session.juz_number,
                "duration_minutes": session.duration_minutes,
                "ayahs_read": session.ayahs_read,
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            })
        
        return {"success": True, "date": today}
        
    except Exception as e:
        logger.error(f"Error recording session: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran-learning/stats/{device_id}")
async def get_learning_stats(device_id: str, days: int = Query(30, ge=1, le=365)):
    """Get detailed learning statistics"""
    from datetime import timedelta
    
    start_date = (date.today() - timedelta(days=days)).isoformat()
    
    sessions = await db.reading_sessions.find({
        "device_id": device_id,
        "date": {"$gte": start_date}
    }).to_list(365)
    
    total_minutes = sum(s.get("duration_minutes", 0) for s in sessions)
    total_ayahs = sum(s.get("ayahs_read", 0) for s in sessions)
    days_active = len(set(s["date"] for s in sessions))
    
    # Get completion data
    progress = await db.quran_learning_progress.find({
        "device_id": device_id
    }).to_list(30)
    
    completed_juz = sum(1 for p in progress if p.get("completed"))
    
    return {
        "period_days": days,
        "total_reading_minutes": total_minutes,
        "total_ayahs_read": total_ayahs,
        "days_active": days_active,
        "average_minutes_per_day": round(total_minutes / max(days_active, 1), 1),
        "completed_juz": completed_juz,
        "sessions": len(sessions)
    }

@api_router.post("/quran-learning/bookmark")
async def save_bookmark(
    device_id: str,
    juz_number: int,
    ayah_number: int,
    surah_name: str = ""
):
    """Save a bookmark for continue reading"""
    try:
        await db.quran_bookmarks.update_one(
            {"device_id": device_id},
            {
                "$set": {
                    "juz_number": juz_number,
                    "ayah_number": ayah_number,
                    "surah_name": surah_name,
                    "updated_at": datetime.utcnow()
                }
            },
            upsert=True
        )
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/quran-learning/bookmark/{device_id}")
async def get_bookmark(device_id: str):
    """Get saved bookmark for continue reading"""
    bookmark = await db.quran_bookmarks.find_one({"device_id": device_id})
    if not bookmark:
        return {"bookmark": None}
    
    return {
        "bookmark": {
            "juz_number": bookmark.get("juz_number"),
            "ayah_number": bookmark.get("ayah_number"),
            "surah_name": bookmark.get("surah_name"),
            "updated_at": bookmark.get("updated_at")
        }
    }

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
