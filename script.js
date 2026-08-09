const videoElement = document.getElementById('webcam');
const canvas2D = document.getElementById('output-canvas');
const ctx2D = canvas2D.getContext('2d');
const hud = document.getElementById('hud-overlay');

let scene, camera, renderer;
let blocksGroup; 
let previewCube; 
const BLOCK_SIZE_3D = 2; 

const registeredBlocks = new Set();

let targetRotationX = 0.3;
let targetRotationY = -0.5;
let currentRotationX = 0.3;
let currentRotationY = -0.5;

let lastRightX = null, lastRightY = null;

const HAND_CONNECTIONS = [
    [0,1], [1,2], [2,3], [3,4],
    [0,5], [5,6], [6,7], [7,8],
    [5,9], [9,10], [10,11], [11,12],
    [9,13], [13,14], [14,15], [15,16],
    [13,17], [17,18], [18,19], [19,20],
    [0,17]
];

function init3DEngine() {
    const container = document.getElementById('webgl-canvas');
    scene = new THREE.Scene();

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 5, 20); 
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ canvas: container, alpha: true, antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);

    blocksGroup = new THREE.Group();
    scene.add(blocksGroup);

    const gridHelper = new THREE.GridHelper(40, 20, 0xff007f, 0x444444);
    gridHelper.position.y = -1;
    blocksGroup.add(gridHelper);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.4);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 10);
    scene.add(dirLight);

    const pointLight = new THREE.PointLight(0x00ffcc, 1, 30);
    pointLight.position.set(0, -5, 5);
    scene.add(pointLight);

    const previewGeo = new THREE.BoxGeometry(BLOCK_SIZE_3D * 0.98, BLOCK_SIZE_3D * 0.98, BLOCK_SIZE_3D * 0.98);
    const previewMat = new THREE.MeshBasicMaterial({
        color: 0x00ffcc,
        wireframe: true,
        transparent: true,
        opacity: 0.6
    });
    previewCube = new THREE.Mesh(previewGeo, previewMat);
    blocksGroup.add(previewCube);

    animate3D();
}

function resizeCanvas() {
    canvas2D.width = window.innerWidth;
    canvas2D.height = window.innerHeight;
    if (camera && renderer) {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function animate3D() {
    requestAnimationFrame(animate3D);

    currentRotationX += (targetRotationX - currentRotationX) * 0.1;
    currentRotationY += (targetRotationY - currentRotationY) * 0.1;

    blocksGroup.rotation.x = currentRotationX;
    blocksGroup.rotation.y = currentRotationY;

    renderer.render(scene, camera);
}

function createCube3D(gridX, gridY) {
    const key = `${gridX},${gridY}`;
    if (registeredBlocks.has(key)) return;
    registeredBlocks.add(key);

    const geometry = new THREE.BoxGeometry(BLOCK_SIZE_3D * 0.95, BLOCK_SIZE_3D * 0.95, BLOCK_SIZE_3D * 0.95);
    const material = new THREE.MeshPhongMaterial({
        color: 0xff007f,
        transparent: true,
        opacity: 0.45,
        shininess: 100,
        specular: 0xffffff
    });

    const cube = new THREE.Mesh(geometry, material);
    cube.position.set(gridX * BLOCK_SIZE_3D, gridY * BLOCK_SIZE_3D, 0);

    const edges = new THREE.EdgesGeometry(geometry);
    const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xff007f, linewidth: 2 }));
    cube.add(line);

    blocksGroup.add(cube);
}

function is5FingersOpen(landmarks) {
    const fingers = [
        { tip: 8, pip: 6 },  
        { tip: 12, pip: 10 },  
        { tip: 16, pip: 14 }, 
        { tip: 20, pip: 18 }  
    ];

    let openFingersCount = 0;
    fingers.forEach(f => {
        if (landmarks[f.tip].y < landmarks[f.pip].y) {
            openFingersCount++;
        }
    });

    const distThumb = Math.abs(landmarks[4].x - landmarks[5].x) > 0.04;
    return (openFingersCount >= 3) && distThumb;
}

function onResults(results) {
    ctx2D.clearRect(0, 0, canvas2D.width, canvas2D.height);

    let leftHandData = null;  
    let rightHandData = null; 

    if (results.multiHandLandmarks && results.multiHandedness) {
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const label = results.multiHandedness[i].label;
            if (label === "Left") { 
                rightHandData = results.multiHandLandmarks[i]; 
            } else { 
                leftHandData = results.multiHandLandmarks[i];  
            }
        }
    }

    let leftIsPinching = false;
    let rightIs5Open = false;

    if (rightHandData) {
        rightIs5Open = is5FingersOpen(rightHandData);
        const rawX = (1 - rightHandData[9].x) * canvas2D.width;
        const rawY = rightHandData[9].y * canvas2D.height;

        if (rightIs5Open) {
            if (lastRightX !== null && lastRightY !== null) {
                const deltaX = rawX - lastRightX;
                const deltaY = rawY - lastRightY;

                targetRotationY -= deltaX * 0.005;
                targetRotationX += deltaY * 0.005;

                targetRotationX = Math.max(-1.2, Math.min(1.2, targetRotationX));
            }
            lastRightX = rawX;
            lastRightY = rawY;
        }

        drawHandSkeleton(rightHandData, rightIs5Open ? '#ffff00' : '#ff007f');
    }

    if (!rightIs5Open) {
        lastRightX = null;
        lastRightY = null;
    }

    if (leftHandData) {
        const thumb = leftHandData[4];
        const index = leftHandData[8];
        const distSq = Math.pow(thumb.x - index.x, 2) + Math.pow(thumb.y - index.y, 2);
        leftIsPinching = distSq < 0.0025;

        const normX = ((1 - (thumb.x + index.x) / 2) - 0.5) * 16; 
        const normY = (0.5 - (thumb.y + index.y) / 2) * 12;

        const leftGridX = Math.round(normX);
        const leftGridY = Math.round(normY);

        if (leftIsPinching) {
            createCube3D(leftGridX, leftGridY);
            previewCube.visible = false;
        } else {
            previewCube.visible = true;
            previewCube.position.set(leftGridX * BLOCK_SIZE_3D, leftGridY * BLOCK_SIZE_3D, 0);
        }

        drawHandSkeleton(leftHandData, leftIsPinching ? '#00ffcc' : '#ff007f');
    } else {
        previewCube.visible = false;
    }

    updateHudStatus(leftIsPinching, rightIs5Open);
}

function drawHandSkeleton(landmarks, color) {
    ctx2D.save();
    HAND_CONNECTIONS.forEach(([start, end]) => {
        const pt1 = landmarks[start]; const pt2 = landmarks[end];
        ctx2D.beginPath();
        ctx2D.moveTo((1 - pt1.x) * canvas2D.width, pt1.y * canvas2D.height);
        ctx2D.lineTo((1 - pt2.x) * canvas2D.width, pt2.y * canvas2D.height);
        ctx2D.strokeStyle = color;
        ctx2D.lineWidth = 4;
        ctx2D.stroke();
    });

    landmarks.forEach((landmark) => {
        ctx2D.beginPath();
        ctx2D.arc((1 - landmark.x) * canvas2D.width, landmark.y * canvas2D.height, 4, 0, 2 * Math.PI);
        ctx2D.fillStyle = '#ffffff';
        ctx2D.fill();
    });
    ctx2D.restore();
}

function updateHudStatus(leftPinch, rightIs5Open) {
    if (rightIs5Open) {
        hud.innerText = `RIGHT HAND ACTIVE // ROTATING VIEW (5 FINGERS OPEN)...`;
        hud.style.color = "#ffff00";
        hud.style.borderColor = "#ffff00";
    } else if (leftPinch) {
        hud.innerText = `LEFT HAND ACTIVE // PLACING CUBE... // BLOCKS: ${registeredBlocks.size}`;
        hud.style.color = "#00ffcc";
        hud.style.borderColor = "#00ffcc";
    } else {
        hud.innerText = `L: PINCH TO PLACE BLOCK // R: OPEN 5 FINGERS TO ROTATE // TOTAL BLOCKS: ${registeredBlocks.size}`;
        hud.style.color = "#ff007f";
        hud.style.borderColor = "rgba(255, 0, 127, 0.3)";
    }
}

const hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
    maxNumHands: 2, 
    modelComplexity: 0, 
    minDetectionConfidence: 0.6, 
    minTrackingConfidence: 0.6
});
hands.onResults(onResults);

async function startCameraSystem() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
            audio: false
        });
        videoElement.srcObject = stream;
        
        function sendFrame() {
            if (!videoElement.paused && !videoElement.ended) {
                hands.send({ image: videoElement }).then(() => {
                    requestAnimationFrame(sendFrame);
                });
            } else {
                requestAnimationFrame(sendFrame);
            }
        }
        videoElement.onloadedmetadata = () => { 
            videoElement.play();
            sendFrame(); 
        };
    } catch (err) {
        hud.innerText = "CAMERA ACCESS ERROR - CHECK PERMISSIONS";
        hud.style.color = "#ff0000";
    }
}

window.onload = () => {
    init3DEngine();
    startCameraSystem();
};