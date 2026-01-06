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
    method: int = 2  # Default to ISNA
    date: Optional[str] = None  # YYYY-MM-DD format

class PrayerTimesResponse(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    fajr: str
    sunrise: str
    dhuhr: str
    asr: str
    sunset: str
    maghrib: str
    isha: str
    midnight: str
    date: str
    hijri_date: str
    hijri_month: str
    hijri_year: str
    method_name: str
    timezone: str
    latitude: float
    longitude: float
    cached_at: datetime = Field(default_factory=datetime.utcnow)

class QiblaResponse(BaseModel):
    direction: float
    latitude: float
    longitude: float
    compass_direction: str

class CitySearchResult(BaseModel):
    name: str
    country: str
    latitude: float
    longitude: float
    timezone: str

class UserSettings(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    device_id: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    city_name: Optional[str] = None
    country: Optional[str] = None
    calculation_method: int = 2
    notifications_enabled: bool = True
    notification_minutes_before: int = 5
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class UserSettingsCreate(BaseModel):
    device_id: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    city_name: Optional[str] = None
    country: Optional[str] = None
    calculation_method: int = 2
    notifications_enabled: bool = True
    notification_minutes_before: int = 5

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

# ==================== HELPER FUNCTIONS ====================

def calculate_qibla_direction(lat: float, lon: float) -> tuple:
    """Calculate Qibla direction from given coordinates to Kaaba"""
    # Kaaba coordinates
    kaaba_lat = 21.4225
    kaaba_lon = 39.8262
    
    # Convert to radians
    lat1 = math.radians(lat)
    lon1 = math.radians(lon)
    lat2 = math.radians(kaaba_lat)
    lon2 = math.radians(kaaba_lon)
    
    # Calculate Qibla direction
    d_lon = lon2 - lon1
    
    x = math.sin(d_lon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(d_lon)
    
    qibla = math.degrees(math.atan2(x, y))
    qibla = (qibla + 360) % 360
    
    # Get compass direction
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
        # Convert from YYYY-MM-DD to DD-MM-YYYY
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

# ==================== API ROUTES ====================

@api_router.get("/")
async def root():
    return {"message": "Islamic Prayer Times API", "version": "1.0.0"}

@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.utcnow().isoformat()}

@api_router.get("/calculation-methods")
async def get_calculation_methods():
    """Get all available prayer time calculation methods"""
    return {"methods": CALCULATION_METHODS}

@api_router.get("/prayer-times")
async def get_prayer_times(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    method: int = Query(2, ge=0, le=15),
    date: Optional[str] = Query(None, description="Date in YYYY-MM-DD format")
):
    """Get prayer times for a location"""
    try:
        # Check cache first
        cache_date = date or datetime.utcnow().strftime("%Y-%m-%d")
        cache_key = f"{latitude:.4f}_{longitude:.4f}_{method}_{cache_date}"
        
        cached = await db.prayer_times_cache.find_one({"cache_key": cache_key})
        if cached:
            logger.info(f"Returning cached prayer times for {cache_key}")
            cached.pop('_id', None)
            cached.pop('cache_key', None)
            return cached
        
        # Fetch from API
        logger.info(f"Fetching prayer times from API for lat={latitude}, lon={longitude}, method={method}")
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
        
        # Cache the result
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

@api_router.get("/prayer-times/month")
async def get_monthly_prayer_times(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180),
    method: int = Query(2, ge=0, le=15),
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2020, le=2100)
):
    """Get prayer times for an entire month (for offline caching)"""
    try:
        url = f"https://api.aladhan.com/v1/calendar/{year}/{month}"
        params = {
            "latitude": latitude,
            "longitude": longitude,
            "method": method
        }
        
        async with httpx.AsyncClient() as client:
            response = await client.get(url, params=params, timeout=60.0)
            if response.status_code != 200:
                raise HTTPException(status_code=502, detail="Failed to fetch monthly prayer times")
            
            api_data = response.json()
            data = api_data.get('data', [])
            
            result = []
            for day_data in data:
                timings = day_data.get('timings', {})
                date_info = day_data.get('date', {})
                hijri = date_info.get('hijri', {})
                
                result.append({
                    "date": date_info.get('gregorian', {}).get('date', ''),
                    "hijri_date": f"{hijri.get('day', '')} {hijri.get('month', {}).get('en', '')} {hijri.get('year', '')}",
                    "fajr": timings.get('Fajr', ''),
                    "sunrise": timings.get('Sunrise', ''),
                    "dhuhr": timings.get('Dhuhr', ''),
                    "asr": timings.get('Asr', ''),
                    "maghrib": timings.get('Maghrib', ''),
                    "isha": timings.get('Isha', '')
                })
            
            return {
                "month": month,
                "year": year,
                "latitude": latitude,
                "longitude": longitude,
                "method": method,
                "method_name": CALCULATION_METHODS.get(method, {}).get('name', 'Unknown'),
                "days": result
            }
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching monthly prayer times: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/qibla")
async def get_qibla_direction(
    latitude: float = Query(..., ge=-90, le=90),
    longitude: float = Query(..., ge=-180, le=180)
):
    """Calculate Qibla direction from given coordinates"""
    qibla_direction, compass = calculate_qibla_direction(latitude, longitude)
    
    return {
        "direction": round(qibla_direction, 2),
        "latitude": latitude,
        "longitude": longitude,
        "compass_direction": compass,
        "kaaba": {
            "latitude": 21.4225,
            "longitude": 39.8262
        }
    }

@api_router.get("/cities/search")
async def search_cities(q: str = Query(..., min_length=2)):
    """Search for cities by name"""
    try:
        # Use a free geocoding API
        url = "https://geocoding-api.open-meteo.com/v1/search"
        params = {
            "name": q,
            "count": 10,
            "language": "en",
            "format": "json"
        }
        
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

@api_router.post("/settings")
async def save_user_settings(settings: UserSettingsCreate):
    """Save or update user settings"""
    try:
        settings_dict = settings.dict()
        settings_dict['updated_at'] = datetime.utcnow()
        
        result = await db.user_settings.update_one(
            {"device_id": settings.device_id},
            {"$set": settings_dict},
            upsert=True
        )
        
        saved = await db.user_settings.find_one({"device_id": settings.device_id})
        saved['_id'] = str(saved['_id'])
        
        return saved
        
    except Exception as e:
        logger.error(f"Error saving settings: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/settings/{device_id}")
async def get_user_settings(device_id: str):
    """Get user settings by device ID"""
    settings = await db.user_settings.find_one({"device_id": device_id})
    if not settings:
        return None
    settings['_id'] = str(settings['_id'])
    return settings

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
