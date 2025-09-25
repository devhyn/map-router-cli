// 라이브러리 불러오기
require('dotenv').config(); // .env 파일의 환경변수를 불러옴
const axios = require('axios'); // HTTP 클라이언트
const prompt = require('prompt-sync')(); // 사용자 입력용

// .env 파일에서 API 키 가져오기
const KAKAO_API_KEY = process.env.KAKAO_API_KEY;
const TMAP_API_KEY = process.env.TMAP_API_KEY;
const NAVER_CLIENT_ID = process.env.NAVER_CLIENT_ID;
const NAVER_CLIENT_SECRET = process.env.NAVER_CLIENT_SECRET;

/**
 * 주소를 위도, 경도 좌표로 변환하는 함수 (카카오 API 사용)
 * @param {string} address - 변환할 주소
 * @returns {object} { lat, lon } 형태의 좌표 객체
 */
async function getCoordinates(address) {
    try {
        const response = await axios.get('https://dapi.kakao.com/v2/local/search/address.json', {
            params: { query: address },
            headers: { 'Authorization': `KakaoAK ${KAKAO_API_KEY}` }
        });
        if (response.data.documents.length === 0) {
            throw new Error('주소를 찾을 수 없습니다.');
        }
        const location = response.data.documents[0];
        return { lon: location.x, lat: location.y };
    } catch (error) {
        console.error('좌표 변환 중 오류 발생:', error.message);
        return null;
    }
}

/**
 * 각 지도 API를 호출하여 경로 정보를 가져오는 함수들
 */
// 1. 카카오맵 길찾기
async function getKakaoRoute(startCoords, endCoords) {
    try {
        const response = await axios.get('https://apis-navi.kakaomobility.com/v1/directions', {
            params: {
                origin: `${startCoords.lon},${startCoords.lat}`,
                destination: `${endCoords.lon},${endCoords.lat}`,
                priority: 'RECOMMEND' // 추천경로
            },
            headers: { 'Authorization': `KakaoAK ${KAKAO_API_KEY}` }
        });
        const route = response.data.routes[0];
        const duration = Math.round(route.summary.duration / 60); // 초 -> 분 변환
        const pathSummary = route.sections[0].guides.map(guide => guide.name).filter(name => name).slice(0, 3).join(' → '); // 주요 도로 3개 요약
        return { platform: '카카오맵', duration: `${duration}분`, path: pathSummary || '경로 정보 없음' };
    } catch (error) {
        return { platform: '카카오맵', error: '경로를 찾지 못했습니다.' };
    }
}

// 2. T맵 길찾기
async function getTmapRoute(startCoords, endCoords) {
    try {
        const response = await axios.post(`https://apis.openapi.sk.com/tmap/routes?version=1&format=json`, {
            startX: startCoords.lon.toString(),
            startY: startCoords.lat.toString(),
            endX: endCoords.lon.toString(),
            endY: endCoords.lat.toString(),
            reqCoordType: 'WGS84GEO',
            resCoordType: 'WGS84GEO',
            searchOption: '0', // 추천 경로
        }, {
            headers: { 'appKey': TMAP_API_KEY }
        });
        const feature = response.data.features[0];
        const duration = Math.round(feature.properties.totalTime / 60); // 초 -> 분 변환
        const pathSummary = feature.properties.description; // T맵은 경로 전체 요약을 제공
        return { platform: 'T맵', duration: `${duration}분`, path: pathSummary };
    } catch (error) {
        return { platform: 'T맵', error: '경로를 찾지 못했습니다.' };
    }
}

// 3. 네이버 지도 길찾기
async function getNaverRoute(startCoords, endCoords) {
    try {
        const response = await axios.get('https://naveropenapi.apigw.ntruss.com/map-direction/v1/driving', {
            params: {
                start: `${startCoords.lon},${startCoords.lat}`,
                goal: `${endCoords.lon},${endCoords.lat}`,
                option: 'trafast' // 실시간 빠른길
            },
            headers: {
                'X-NCP-APIGW-API-KEY-ID': NAVER_CLIENT_ID,
                'X-NCP-APIGW-API-KEY': NAVER_CLIENT_SECRET
            }
        });
        const route = response.data.route.trafast[0];
        const duration = Math.round(route.summary.duration / 1000 / 60); // 밀리초 -> 분 변환
        // 네이버는 경로 요약으로 주요 경유지를 배열로 제공
        const pathSummary = route.summary.waypoints.map(point => point.name).filter(name => name).join(' → ');
        return { platform: '네이버 지도', duration: `${duration}분`, path: pathSummary };
    } catch (error) {
        return { platform: '네이버 지도', error: '경로를 찾지 못했습니다.' };
    }
}


/**
 * 메인 실행 함수
 */
async function main() {
    console.log("🚗 경로 비교 프로그램에 오신 것을 환영합니다!");
    const startAddress = prompt('출발지를 입력하세요: ');
    const endAddress = prompt('도착지를 입력하세요: ');
    // 출발 시간은 API마다 적용 방식이 다르므로 이 예제에서는 '현재 시간 출발'을 기준으로 함
    
    console.log('\n🗺️  주소를 좌표로 변환 중...');
    const startCoords = await getCoordinates(startAddress);
    const endCoords = await getCoordinates(endAddress);

    if (!startCoords || !endCoords) {
        console.log("프로그램을 종료합니다.");
        return;
    }

    console.log('🚀 각 지도 서비스에서 경로를 검색합니다. 잠시만 기다려주세요...');
    
    // 모든 API를 동시에 호출하여 결과를 기다림
    const results = await Promise.all([
        getKakaoRoute(startCoords, endCoords),
        getTmapRoute(startCoords, endCoords),
        getNaverRoute(startCoords, endCoords)
    ]);

    console.log("\n✅ 경로 검색 결과입니다.");
    console.log("==================================================");
    results.forEach(result => {
        if (result.error) {
            console.log(`- ${result.platform}: ${result.error}`);
        } else {
            console.log(`- [${result.platform}]`);
            console.log(`  > 예상 소요 시간: ${result.duration}`);
            console.log(`  > 추천 경로 요약: ${result.path}`);
        }
        console.log("--------------------------------------------------");
    });
}

// 프로그램 실행
main();
