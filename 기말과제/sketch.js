// 야작 앱 - 손가락 총 조준 + Choose Your Player + p5.party + PeerJS + 핀치/마우스 그리기 + 돌발 작업과정 공유 + 박제 쌓기 + 엔딩 수면왕 랭킹 & 박제 전시관 + 실시간 커스텀 무빙 메시지

let video;
let handPose;
let hands = [];

// --- 플레이어 목록 & 이름 저장 (localStorage) ---
let players = ["나영", "도히", "민서", "재인", "민솔"];
let myName = "";
let needsName = false;
let playerCardBtns = [];
let editNameBtn;

// --- 세션(대기/진행/종료) 상태 변수 ---
let sessionState = "lobby"; // "lobby" | "active" | "ended"
let sessionStartTime = 0;
let sessionDurationStr = "0분 0초";
let successCount = 0;
let failCount = 0;

// --- 사운드 & 알림 변수 ---
let audioCtx = null;
let warnPlayed = false;

// --- 레이아웃 & 칠판 ---
let mode = "camera";
let chalkLayer;
let missionChalkLayer;
let toggleBtn, clearBtn, startBtn, endBtn, backBtn;
let cx, cy, cw, ch;

// --- 움직이는 커스텀 메시지 & 꼬리 버튼 & 인라인 입력 ---
let msgDist = 0;
let customMsg = "오늘 밤샘 파이팅!! 조는 사람 바로 박제함 👀";
let tailBtns = [];
let editMsgBtns = [];
let msgInput = null;
let msgSaveBtn = null;
let isEditingMsg = false;
let tempNotice = "";
let tempNoticeTimer = 0;

// --- 미션 & 작업과정 공유 & 박제 상태 변수 ---
let shapes = ["동그라미", "세모", "별"];
let targetShape = "";
let missionState = "waiting"; // "waiting" | "mission" | "success" | "fail"
let missionType = "shape"; // "shape" | "share"
let missionCount = 0;
let isPersonalMission = false;
let stateStartTime = 0;
let WAIT_TIME = 30000;
let MISSION_TIME = 20000;
let SHARE_TIME = 15000;
let RESULT_TIME = 2500;
let feedbackMsg = "";
let pinnedImageCache = {};

// --- 작업과정 공유(카메라 찰칵 / 파일 드래그 흡수) 변수 ---
let shareArmed = false;
let shareBtnRect = null;
let isDraggingFile = false;
let absorbedImg = null;

// --- 손가락 총 조준 상태 변수 ---
let friendBoxes = [];
let aimTargetIdx = -1;
let aimStartTime = 0;
let AIM_LOCK_TIME = 1200;
let lastShotTime = 0;
let isGunActive = false;
let gunMissCount = 0;
let smoothAimX = 0;
let smoothAimY = 0;

// --- 개인 미션 타겟 선택 팝업 변수 ---
let selectingTarget = false;
let targetSelectBtns = [];
let lastPersonalMissionId = 0;

// --- 손가락 핀치 & 마우스 그리기 상태 변수 ---
let path = [];
let isPinching = false;
let pinchMissCount = 0;
let prevX = null;
let prevY = null;

// --- 멀티플레이(p5.party + PeerJS) 변수 ---
let shared, guests, me;
let peer;
let remoteVideos = {};
let calledPeers = {};

function preload() {
  myName = localStorage.getItem("yajak_user_name") || "";

  partyConnect("wss://demoserver.p5party.org", "yajak_5room");
  shared = partyLoadShared("shared", {
    sessionState: "lobby",
    customMsg: "오늘 밤샘 파이팅!! 조는 사람 바로 박제함 👀",
    pinnedPhotos: [],
    pinCounts: {},
    personalMission: null,
  });
  me = partyLoadMyShared({
    peerId: "",
    name: myName || "",
  });
  guests = partyLoadGuestShareds();
}

function setup() {
  let cnv = createCanvas(windowWidth, windowHeight);

  if (shared && shared.customMsg) {
    customMsg = shared.customMsg;
  }

  // 이미지 파일 드래그 앤 드롭 흡수 이벤트 등록
  cnv.elt.addEventListener("dragover", (e) => {
    e.preventDefault();
    if (
      sessionState === "active" &&
      missionState === "mission" &&
      missionType === "share"
    ) {
      isDraggingFile = true;
    }
  });
  cnv.elt.addEventListener("dragleave", () => {
    isDraggingFile = false;
  });
  cnv.elt.addEventListener("drop", handleFileDrop);

  if (!myName || !players.includes(myName)) {
    needsName = true;
  }

  video = createCapture(VIDEO, { flipped: true });
  video.size(640, 480);
  video.hide();

  initPeer();
  startHandPoseWhenReady();

  editNameBtn = createButton("✏️ 이름 변경");
  editNameBtn.mousePressed(openNameEditor);
  styleButton(editNameBtn, "#254434", "6px 14px", "13px");

  toggleBtn = createButton("칠판으로 전환");
  toggleBtn.mousePressed(toggleMode);
  styleButton(toggleBtn, "#254434");

  clearBtn = createButton("칠판 지우기");
  clearBtn.mousePressed(() => chalkLayer.clear());
  styleButton(clearBtn, "#254434");

  startBtn = createButton("🌙 야작 시작");
  startBtn.mousePressed(startSession);
  styleButton(startBtn, "#2f6b47", "14px 32px", "18px");

  endBtn = createButton("야작 끝");
  endBtn.mousePressed(endSession);
  styleButton(endBtn, "#8c2d35");

  backBtn = createButton("대기 화면으로");
  backBtn.mousePressed(goToLobby);
  styleButton(backBtn, "#254434", "10px 24px", "15px");

  setupMsgEditorUI();
  updateLayout();
  updateButtonVisibility();

  setInterval(() => {
    if (!needsName && sessionState === "active") {
      updateMissionState();
      checkPersonalMission();
    }
    connectToNewGuests();
  }, 1000);
}

// --- 커스텀 메시지 입력 UI 초기화 ---
function setupMsgEditorUI() {
  msgInput = createInput(customMsg);
  msgInput.attribute("maxlength", "42");
  msgInput.attribute("placeholder", "돌아다닐 문구를 입력하세요...");
  msgInput.style("padding", "8px 12px");
  msgInput.style("font-size", "14px");
  msgInput.style("font-weight", "bold");
  msgInput.style("border", "2px solid #ffe682");
  msgInput.style("border-radius", "8px");
  msgInput.style("background", "#101c16");
  msgInput.style("color", "#fff08c");
  msgInput.style("outline", "none");
  msgInput.style("width", "320px");
  msgInput.hide();

  msgInput.elt.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      saveCustomMsg();
    } else if (e.key === "Escape") {
      closeMsgEditor();
    }
  });

  msgSaveBtn = createButton("적용");
  msgSaveBtn.mousePressed(saveCustomMsg);
  styleButton(msgSaveBtn, "#2f6b47", "8px 14px", "13px");
  msgSaveBtn.hide();
}

function openMsgEditor() {
  if (sessionState !== "active" || needsName || selectingTarget) return;
  isEditingMsg = true;
  msgInput.value(customMsg);
  positionMsgEditor();
  msgInput.show();
  msgSaveBtn.show();
  setTimeout(() => msgInput.elt.focus(), 10);
}

function positionMsgEditor() {
  let inputW = 320;
  let btnW = 62;
  let gap = 8;
  let totalW = inputW + gap + btnW;
  let startX = width / 2 - totalW / 2;
  let yPos = height - 82;

  msgInput.position(startX, yPos);
  msgSaveBtn.position(startX + inputW + gap, yPos);
}

function saveCustomMsg() {
  let nextVal = (msgInput.value() || "").trim();
  if (!nextVal) {
    tempNotice = "⚠️ 문구를 비워둘 수 없어요!";
    tempNoticeTimer = millis();
    return;
  }
  customMsg = nextVal;
  if (shared) {
    shared.customMsg = customMsg;
  }
  closeMsgEditor();
  tempNotice = `💬 배너 문구 변경 완료! ("${customMsg}")`;
  tempNoticeTimer = millis();
}

function closeMsgEditor() {
  isEditingMsg = false;
  msgInput.hide();
  msgSaveBtn.hide();
}

// --- 드래그한 캡쳐 파일 흡수 처리 ---
function handleFileDrop(e) {
  e.preventDefault();
  isDraggingFile = false;

  if (
    sessionState !== "active" ||
    missionState !== "mission" ||
    missionType !== "share"
  ) {
    return;
  }

  let files = e.dataTransfer ? e.dataTransfer.files : null;
  if (!files || files.length === 0) return;

  let file = files[0];
  if (!file.type.startsWith("image/")) {
    tempNotice = "⚠️ 이미지 파일(PNG, JPG)만 흡수할 수 있어요!";
    tempNoticeTimer = millis();
    return;
  }

  let reader = new FileReader();
  reader.onload = (ev) => {
    loadImage(ev.target.result, (img) => {
      absorbedImg = img;
      completeShareMission("🖥️ 캡쳐 파일 흡수 완료! 작업 인증 성공!");
    });
  };
  reader.readAsDataURL(file);
}

function completeShareMission(msg) {
  missionState = "success";
  isPersonalMission = false;
  shareArmed = false;
  successCount++;
  stateStartTime = millis();
  feedbackMsg = msg;
  playSound("shutter");
  setTimeout(() => playSound("success"), 140);
  resetStroke();
}

function selectPlayer(chosenName) {
  myName = chosenName;
  localStorage.setItem("yajak_user_name", myName);
  if (me) me.name = myName;

  needsName = false;
  updateButtonVisibility();
}

function openNameEditor() {
  needsName = true;
  closeMsgEditor();
  updateButtonVisibility();
}

async function startHandPoseWhenReady() {
  try {
    handPose = await ml5.handPose({ runtime: "tfjs" });
    if (handPose.ready) await handPose.ready;

    while (
      !video ||
      !video.elt ||
      video.elt.readyState < 2 ||
      video.elt.videoWidth === 0
    ) {
      await new Promise((r) => setTimeout(r, 100));
    }

    handPose.detectStart(video, gotHands);
    console.log("handPose 시작 완료!");
  } catch (err) {
    console.log("handPose 로드 에러:", err);
  }
}

// --- PeerJS 실시간 영상 연결 ---
function initPeer() {
  peer = new Peer({
    config: {
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
      ],
    },
  });

  peer.on("open", (id) => {
    me.peerId = id;
    if (myName) me.name = myName;
  });

  peer.on("call", (call) => {
    const answerWhenReady = (tries = 0) => {
      if (video && video.elt && video.elt.srcObject) {
        call.answer(video.elt.srcObject);
        call.on("stream", (remoteStream) => {
          addRemoteVideo(call.peer, remoteStream);
        });
        call.on("close", () => removeRemoteVideo(call.peer));
        call.on("error", () => removeRemoteVideo(call.peer));
      } else if (tries < 25) {
        setTimeout(() => answerWhenReady(tries + 1), 200);
      }
    };
    answerWhenReady();
  });
}

function connectToNewGuests() {
  if (!peer || !me || !me.peerId || !guests) return;
  if (!video || !video.elt || !video.elt.srcObject) return;

  let activeIds = new Set(guests.map((g) => g.peerId).filter(Boolean));
  for (let pid in remoteVideos) {
    if (!activeIds.has(pid)) {
      removeRemoteVideo(pid);
    }
  }

  let now = millis();
  for (let g of guests) {
    if (!g.peerId || g.peerId === me.peerId || remoteVideos[g.peerId]) {
      continue;
    }

    // 한쪽(peerId가 더 작은 쪽)만 전화를 걸어 동시 충돌 방지
    if (me.peerId < g.peerId) {
      let lastTry = calledPeers[g.peerId] || 0;
      if (now - lastTry > 7000) {
        calledPeers[g.peerId] = now;
        let call = peer.call(g.peerId, video.elt.srcObject);
        if (call) {
          call.on("stream", (remoteStream) => {
            addRemoteVideo(g.peerId, remoteStream);
          });
          call.on("close", () => removeRemoteVideo(g.peerId));
          call.on("error", () => {
            delete calledPeers[g.peerId];
          });
        }
      }
    }
  }
}

function addRemoteVideo(peerId, stream) {
  if (remoteVideos[peerId]) {
    if (remoteVideos[peerId].srcObject !== stream) {
      remoteVideos[peerId].srcObject = stream;
    }
    return;
  }
  let vid = document.createElement("video");
  vid.srcObject = stream;
  vid.muted = true;
  vid.playsInline = true;
  vid.autoplay = true;

  // DOM에 붙여야 크롬이 프레임 드랍(버벅거림)을 일으키지 않음
  vid.style.position = "fixed";
  vid.style.top = "0";
  vid.style.left = "0";
  vid.style.width = "2px";
  vid.style.height = "2px";
  vid.style.opacity = "0.001";
  vid.style.pointerEvents = "none";
  document.body.appendChild(vid);

  vid.play().catch(() => {});
  remoteVideos[peerId] = vid;
}

function removeRemoteVideo(peerId) {
  if (remoteVideos[peerId]) {
    if (remoteVideos[peerId].parentNode) {
      remoteVideos[peerId].parentNode.removeChild(remoteVideos[peerId]);
    }
    delete remoteVideos[peerId];
  }
  delete calledPeers[peerId];
}

// --- 사운드 잠금 해제 및 효과음 생성 ---
function unlockAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
}

function playSound(type) {
  if (!audioCtx) return;
  let now = audioCtx.currentTime;

  if (type === "warn") {
    playTone(660, now, 0.09, 0.12, "triangle");
  } else if (type === "mission") {
    playTone(523.25, now, 0.25, 0.2, "sine");
    playTone(659.25, now + 0.14, 0.25, 0.2, "sine");
    playTone(783.99, now + 0.28, 0.4, 0.22, "sine");
  } else if (type === "success") {
    playTone(659.25, now, 0.18, 0.18, "sine");
    playTone(880.0, now + 0.1, 0.3, 0.2, "sine");
  } else if (type === "shutter") {
    playTone(1200, now, 0.04, 0.22, "square");
    playTone(850, now + 0.045, 0.06, 0.18, "triangle");
  } else if (type === "shoot") {
    let osc = audioCtx.createOscillator();
    let gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } else if (type === "fail") {
    playTone(392.0, now + 0.0, 0.12, 0.16, "square");
    playTone(523.25, now + 0.14, 0.28, 0.18, "square");
    playTone(493.88, now + 0.48, 0.12, 0.16, "square");
    playTone(466.16, now + 0.62, 0.12, 0.16, "square");
    playTone(440.0, now + 0.76, 0.12, 0.16, "square");

    let osc = audioCtx.createOscillator();
    let gain = audioCtx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(415.3, now + 0.92);
    osc.frequency.exponentialRampToValueAtTime(130, now + 1.65);

    gain.gain.setValueAtTime(0.18, now + 0.92);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.7);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now + 0.92);
    osc.stop(now + 1.7);
  }
}

function playTone(freq, startTime, duration, volume, waveType) {
  let osc = audioCtx.createOscillator();
  let gain = audioCtx.createGain();
  osc.type = waveType;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

function sendMissionNotification() {
  if ("Notification" in window && Notification.permission === "granted") {
    let title =
      missionType === "share"
        ? "📸 돌발 작업과정 공유!"
        : isPersonalMission
          ? "🎯 개인 저격 미션!"
          : "⚡ 돌발 야작 미션!";
    let body =
      missionType === "share"
        ? `카메라로 보여주거나 캡쳐 파일을 드래그하세요! (${SHARE_TIME / 1000}초)`
        : `[${targetShape}] 그리기가 시작됐어요! (${MISSION_TIME / 1000}초 안에 확인)`;
    let noti = new Notification(title, { body });
    noti.onclick = () => {
      window.focus();
      noti.close();
    };
  }
}

function styleButton(btn, bg, pad = "8px 16px", fontSize = "14px") {
  btn.style("padding", pad);
  btn.style("font-size", fontSize);
  btn.style("font-weight", "bold");
  btn.style("border", "2px solid #ffffff");
  btn.style("border-radius", "8px");
  btn.style("background", bg);
  btn.style("color", "#ffffff");
  btn.style("cursor", "pointer");
}

function updateLayout() {
  cw = width * 0.56;
  ch = height * 0.64;
  cx = (width - cw) / 2;
  cy = (height - ch) / 2;

  chalkLayer = createGraphics(cw, ch);
  missionChalkLayer = createGraphics(cw, ch);

  editNameBtn.position(cx + cw - 122, cy + 16);

  toggleBtn.position(cx, cy - 44);
  clearBtn.position(cx + 130, cy - 44);
  endBtn.position(cx + cw - 92, cy - 44);

  startBtn.position(cx + cw / 2 - 80, cy + ch / 2 + 45);
  backBtn.position(width / 2 - 70, 274);

  if (isEditingMsg) {
    positionMsgEditor();
  }
}

function updateButtonVisibility() {
  if (needsName) {
    editNameBtn.hide();
    startBtn.hide();
    toggleBtn.hide();
    clearBtn.hide();
    endBtn.hide();
    backBtn.hide();
    closeMsgEditor();
    return;
  }

  if (sessionState === "lobby") {
    startBtn.show();
    editNameBtn.show();
    toggleBtn.hide();
    clearBtn.hide();
    endBtn.hide();
    backBtn.hide();
    closeMsgEditor();
  } else if (sessionState === "active") {
    startBtn.hide();
    editNameBtn.hide();
    toggleBtn.show();
    if (mode === "chalkboard") clearBtn.show();
    else clearBtn.hide();
    endBtn.show();
    backBtn.hide();
  } else if (sessionState === "ended") {
    startBtn.hide();
    editNameBtn.hide();
    toggleBtn.hide();
    clearBtn.hide();
    endBtn.hide();
    backBtn.show();
    closeMsgEditor();
  }
}

function startSession() {
  unlockAudio();
  if ("Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
  if (shared) {
    shared.sessionState = "active";
    shared.pinnedPhotos = [];
    shared.pinCounts = {};
    shared.personalMission = null;
  }
  applyStartSession();
}

function applyStartSession() {
  sessionState = "active";
  sessionStartTime = millis();
  successCount = 0;
  failCount = 0;
  missionCount = 0;
  mode = "camera";
  selectingTarget = false;
  isPersonalMission = false;
  missionType = "shape";
  shareArmed = false;
  shareBtnRect = null;
  absorbedImg = null;
  isDraggingFile = false;
  aimTargetIdx = -1;
  aimStartTime = 0;
  isGunActive = false;
  gunMissCount = 0;
  lastShotTime = 0;
  closeMsgEditor();
  toggleBtn.html("칠판으로 전환");
  chalkLayer.clear();
  resetStroke();

  missionState = "waiting";
  warnPlayed = false;
  stateStartTime = millis();
  feedbackMsg = "";

  updateButtonVisibility();
}

function endSession() {
  if (shared) shared.sessionState = "ended";
  applyEndSession();
}

function applyEndSession() {
  sessionState = "ended";
  selectingTarget = false;
  aimTargetIdx = -1;
  isGunActive = false;
  gunMissCount = 0;
  isDraggingFile = false;
  closeMsgEditor();
  let totalSec = floor((millis() - sessionStartTime) / 1000);
  let mins = floor(totalSec / 60);
  let secs = totalSec % 60;
  sessionDurationStr = `${mins}분 ${secs}초`;

  resetStroke();
  updateButtonVisibility();
}

function goToLobby() {
  if (shared) {
    shared.sessionState = "lobby";
    shared.pinnedPhotos = [];
    shared.pinCounts = {};
    shared.personalMission = null;
  }
  applyGoToLobby();
}

function applyGoToLobby() {
  sessionState = "lobby";
  selectingTarget = false;
  aimTargetIdx = -1;
  isGunActive = false;
  gunMissCount = 0;
  isDraggingFile = false;
  closeMsgEditor();
  resetStroke();
  updateButtonVisibility();
}

function syncSharedState() {
  if (!shared) return;
  if (shared.sessionState && shared.sessionState !== sessionState) {
    if (shared.sessionState === "active") applyStartSession();
    else if (shared.sessionState === "ended") applyEndSession();
    else if (shared.sessionState === "lobby") applyGoToLobby();
  }
  if (!isEditingMsg && shared.customMsg && shared.customMsg !== customMsg) {
    customMsg = shared.customMsg;
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  updateLayout();
}

function toggleMode() {
  if (mode === "camera") {
    mode = "chalkboard";
    toggleBtn.html("카메라로 전환");
  } else {
    mode = "camera";
    toggleBtn.html("칠판으로 전환");
  }
  updateButtonVisibility();
}

function gotHands(results) {
  hands = results;
}

function draw() {
  if (!needsName) {
    syncSharedState();
  }

  background(30, 52, 40);
  drawChalkboardFrame();

  if (needsName) {
    drawFriendCorners(true);
    drawPlayerSelectScreen();
    return;
  }

  if (sessionState === "lobby") {
    drawFriendCorners(true);
    drawLobbyScreen();
  } else if (sessionState === "active") {
    drawMovingMessage();
    updateMissionState();
    checkPersonalMission();
    drawCenterArea();
    drawFriendCorners(false);
    drawPinnedPhotos();
    if (selectingTarget) {
      drawTargetSelector();
    } else if (missionState === "waiting") {
      handleFingerGunAim();
      drawCrosshair();
    }
    drawTempNotice();
  } else if (sessionState === "ended") {
    drawEndedScreen();
    drawEndedPinnedPhotos();
  }
}

// --- 손가락 총 모양 인식 & 전체 화면 조준선 ---
function isFingerGun(hand) {
  if (!hand || !hand.keypoints || hand.keypoints.length < 21) return false;
  let kp = hand.keypoints;
  let wrist = kp[0];
  let indexMcp = kp[5],
    indexPip = kp[6],
    indexTip = kp[8];
  let middleMcp = kp[9],
    middleTip = kp[12];
  let ringMcp = kp[13],
    ringTip = kp[16];
  let pinkyMcp = kp[17],
    pinkyTip = kp[20];

  let palmSize = dist(wrist.x, wrist.y, middleMcp.x, middleMcp.y);
  if (palmSize < 10) return false;

  let dIndexTip = dist(wrist.x, wrist.y, indexTip.x, indexTip.y);
  let dIndexPip = dist(wrist.x, wrist.y, indexPip.x, indexPip.y);
  let dIndexLen = dist(indexMcp.x, indexMcp.y, indexTip.x, indexTip.y);
  let indexExtended =
    dIndexTip > dIndexPip * 1.1 && dIndexLen > palmSize * 0.55;

  let middleCurled =
    dist(wrist.x, wrist.y, middleTip.x, middleTip.y) <
    dist(wrist.x, wrist.y, middleMcp.x, middleMcp.y) * 1.38;
  let ringCurled =
    dist(wrist.x, wrist.y, ringTip.x, ringTip.y) <
    dist(wrist.x, wrist.y, ringMcp.x, ringMcp.y) * 1.38;
  let pinkyCurled =
    dist(wrist.x, wrist.y, pinkyTip.x, pinkyTip.y) <
    dist(wrist.x, wrist.y, pinkyMcp.x, pinkyMcp.y) * 1.38;

  let curledCount =
    (middleCurled ? 1 : 0) + (ringCurled ? 1 : 0) + (pinkyCurled ? 1 : 0);

  return indexExtended && curledCount >= 2;
}

function handleFingerGunAim() {
  let detectedGun = false;
  let rawTargetX = smoothAimX;
  let rawTargetY = smoothAimY;

  if (hands && hands.length > 0) {
    for (let h of hands) {
      if (isFingerGun(h)) {
        detectedGun = true;
        let tip = h.keypoints[8];
        let flippedX = video.width - tip.x;
        rawTargetX = map(
          tip.x,
          video.width * 0.15,
          video.width * 0.85,
          0,
          width,
          true,
        );
        rawTargetY = map(
          tip.y,
          video.height * 0.15,
          video.height * 0.85,
          0,
          height,
          true,
        );
        break;
      }
    }
  }

  if (detectedGun) {
    if (!isGunActive) {
      smoothAimX = rawTargetX;
      smoothAimY = rawTargetY;
    } else {
      smoothAimX = lerp(smoothAimX, rawTargetX, 0.35);
      smoothAimY = lerp(smoothAimY, rawTargetY, 0.35);
    }
    isGunActive = true;
    gunMissCount = 0;
  } else {
    gunMissCount++;
    if (gunMissCount > 10) {
      isGunActive = false;
      aimTargetIdx = -1;
      aimStartTime = 0;
      return;
    }
  }

  let hoveredIdx = -1;
  for (let i = 0; i < friendBoxes.length; i++) {
    let b = friendBoxes[i];
    if (
      smoothAimX > b.x &&
      smoothAimX < b.x + b.w &&
      smoothAimY > b.y &&
      smoothAimY < b.y + b.h
    ) {
      hoveredIdx = i;
      break;
    }
  }

  if (hoveredIdx !== -1 && millis() - lastShotTime > 3000) {
    if (aimTargetIdx !== hoveredIdx) {
      aimTargetIdx = hoveredIdx;
      aimStartTime = millis();
    }
    let elapsed = millis() - aimStartTime;
    if (elapsed >= AIM_LOCK_TIME) {
      fireSnipeAt(friendBoxes[hoveredIdx]);
      lastShotTime = millis();
      aimTargetIdx = -1;
      aimStartTime = 0;
    }
  } else {
    aimTargetIdx = -1;
    aimStartTime = 0;
  }
}

function drawCrosshair() {
  if (!isGunActive) return;

  let progress = 0;
  let onTarget = aimTargetIdx !== -1;
  if (onTarget && aimStartTime > 0) {
    progress = constrain((millis() - aimStartTime) / AIM_LOCK_TIME, 0, 1);
  }

  push();
  let col = onTarget ? color(255, 75, 85) : color(255, 235, 130);

  stroke(red(col), green(col), blue(col), 80);
  strokeWeight(1);
  line(smoothAimX, 0, smoothAimX, height);
  line(0, smoothAimY, width, smoothAimY);

  noFill();
  stroke(col);
  strokeWeight(2.5);
  circle(smoothAimX, smoothAimY, 42);
  circle(smoothAimX, smoothAimY, 10);

  line(smoothAimX - 28, smoothAimY, smoothAimX - 10, smoothAimY);
  line(smoothAimX + 10, smoothAimY, smoothAimX + 28, smoothAimY);
  line(smoothAimX, smoothAimY - 28, smoothAimX, smoothAimY - 10);
  line(smoothAimX, smoothAimY + 10, smoothAimX, smoothAimY + 28);

  if (onTarget && progress > 0) {
    stroke(255, 255, 255);
    strokeWeight(4);
    arc(smoothAimX, smoothAimY, 56, 56, -HALF_PI, -HALF_PI + TWO_PI * progress);
  }
  pop();
}

function fireSnipeAt(box) {
  playSound("shoot");
  let chosenShape = random(shapes);

  if (box.guest && box.guest.peerId) {
    if (shared) {
      shared.personalMission = {
        id: Date.now(),
        targetPeerId: box.guest.peerId,
        targetShape: chosenShape,
      };
    }
    tempNotice = `🔫 탕! ${box.displayName}에게 [${chosenShape}] 저격 미션 발송!`;
  } else {
    tempNotice = `🔫 탕! (${box.displayName}에 아직 친구가 없어요)`;
  }
  tempNoticeTimer = millis();
}

// --- Choose Your Player 화면 ---
function drawPlayerSelectScreen() {
  playerCardBtns = [];

  fill(24, 42, 33);
  stroke(255, 255, 255, 130);
  strokeWeight(2);
  rect(cx, cy, cw, ch, 10);

  push();
  noStroke();
  textAlign(CENTER, CENTER);

  fill(255, 240, 140);
  textSize(32);
  textStyle(BOLD);
  text("CHOOSE YOUR PLAYER", cx + cw / 2, cy + ch / 2 - 110);

  fill(255, 255, 255, 210);
  textSize(15);
  textStyle(NORMAL);
  text("본인 이름을 클릭해 야작실에 입장하세요", cx + cw / 2, cy + ch / 2 - 68);

  let gap = 14;
  let cardW = min(114, (cw - 80 - gap * (players.length - 1)) / players.length);
  let cardH = 128;
  let totalW = cardW * players.length + gap * (players.length - 1);
  let startX = cx + (cw - totalW) / 2 + cardW / 2;
  let cardY = cy + ch / 2 + 28;

  rectMode(CENTER);
  for (let i = 0; i < players.length; i++) {
    let pName = players[i];
    let px = startX + i * (cardW + gap);

    let isHovered =
      mouseX > px - cardW / 2 &&
      mouseX < px + cardW / 2 &&
      mouseY > cardY - cardH / 2 &&
      mouseY < cardY + cardH / 2;

    let isOnline =
      guests &&
      guests.some((g) => g.name === pName && (!me || g.peerId !== me.peerId));

    if (isHovered) {
      fill(47, 107, 71);
      stroke(255, 235, 140);
      strokeWeight(3);
    } else {
      fill(32, 58, 45);
      stroke(255, 255, 255, 130);
      strokeWeight(1.5);
    }
    rect(px, cardY, cardW, cardH, 12);

    noStroke();
    fill(255, 235, 140, 210);
    textSize(12);
    textStyle(BOLD);
    text(`P${i + 1}`, px, cardY - 36);

    fill(255);
    textSize(22);
    textStyle(BOLD);
    text(pName, px, cardY + 2);

    if (isOnline) {
      fill(130, 240, 160);
      textSize(11);
      textStyle(NORMAL);
      text("● 접속 중", px, cardY + 38);
    } else if (myName === pName) {
      fill(255, 235, 140, 200);
      textSize(11);
      textStyle(NORMAL);
      text("이전 선택", px, cardY + 38);
    }

    playerCardBtns.push({
      x: px,
      y: cardY,
      w: cardW,
      h: cardH,
      name: pName,
    });
  }
  pop();
}

function drawLobbyScreen() {
  fill(24, 42, 33);
  stroke(255, 255, 255, 130);
  strokeWeight(2);
  rect(cx, cy, cw, ch, 10);

  noStroke();
  textAlign(CENTER, CENTER);

  fill(255, 240, 140);
  textSize(34);
  textStyle(BOLD);
  text("🌙 야작 대기실", cx + cw / 2, cy + ch / 2 - 75);

  fill(170, 240, 190);
  textSize(16);
  text(`내 플레이어: ${myName}`, cx + cw / 2, cy + ch / 2 - 32);

  let connectedCount = guests ? guests.length : 1;
  fill(255, 255, 255, 210);
  textSize(15);
  textStyle(NORMAL);
  text(
    `현재 접속 인원: ${connectedCount}명 — 준비가 되면 야작을 시작하세요!`,
    cx + cw / 2,
    cy + ch / 2 + 5,
  );
}

// --- 새 야작 끝 엔딩 화면 (상단 컴팩트 랭킹 카드) ---
function drawEndedScreen() {
  fill("#f4f4ec");
  noStroke();
  textAlign(CENTER, CENTER);
  textSize(30);
  textStyle(BOLD);
  text("🎉 오늘 야작 끝! 수고했어요", width / 2, 48);

  let cardW = min(560, width * 0.72);
  let cardH = 180;
  let cardX = width / 2 - cardW / 2;
  let cardY = 80;

  fill("#254434");
  stroke("#e6e2c8");
  strokeWeight(2);
  rect(cardX, cardY, cardW, cardH, 14);

  noStroke();
  fill("#f4f4ec");
  textSize(14);
  textStyle(NORMAL);
  text(
    `참여자: ${myName}   |   야작 시간: ${sessionDurationStr}   |   성공 ${successCount}회 · 박제 ${failCount}회`,
    width / 2,
    cardY + 24,
  );

  stroke(230, 226, 200, 80);
  strokeWeight(1);
  line(cardX + 24, cardY + 42, cardX + cardW - 24, cardY + 42);

  noStroke();
  fill("#f4d35e");
  textSize(16);
  textStyle(BOLD);
  text("🏆 오늘의 수면왕 랭킹 (최다 박제)", width / 2, cardY + 62);

  let counts = shared && shared.pinCounts ? shared.pinCounts : {};
  let ranking = Object.entries(counts).sort((a, b) => b[1] - a[1]);

  if (ranking.length === 0) {
    fill("#b8cbb8");
    textSize(14);
    textStyle(NORMAL);
    text("✨ 아무도 안 졸았어요! 전원 생존 👏", width / 2, cardY + 115);
  } else {
    let topCount = ranking[0][1];
    for (let i = 0; i < min(ranking.length, 4); i++) {
      let [pName, cnt] = ranking[i];
      let isFirst = cnt === topCount;
      let rowY = cardY + 90 + i * 21;

      fill(isFirst ? "#f4d35e" : "#f4f4ec");
      textSize(isFirst ? 15 : 13);
      textStyle(isFirst ? BOLD : NORMAL);
      let badge = isFirst ? "👑" : `${i + 1}위`;
      let suffix = isFirst ? " (수면왕!)" : "";
      text(`${badge}  ${pName}  —  ${cnt}회 박제${suffix}`, width / 2, rowY);
    }
  }
}

// --- 엔딩 화면: 박제 사진 전시관 (크고 잘 보이게 넓게 전시) ---
function drawEndedPinnedPhotos() {
  let list = shared && shared.pinnedPhotos ? shared.pinnedPhotos : [];

  fill("#e6e2c8");
  noStroke();
  textAlign(CENTER, CENTER);
  textSize(17);
  textStyle(BOLD);
  text(`📌 오늘의 박제 사진 전시관 (${list.length}장)`, width / 2, 338);

  if (list.length === 0) {
    fill("#8fb39b");
    textSize(15);
    textStyle(NORMAL);
    text(
      "전시할 박제 사진이 없어요! 다들 아주 열심히 작업했네요 🔥",
      width / 2,
      430,
    );
    return;
  }

  let areaTop = 370;
  let areaBot = height - 30;
  let areaH = max(220, areaBot - areaTop);
  let areaW = width - 90;

  let count = list.length;
  let rows = count <= 4 ? 1 : 2;
  let cols = ceil(count / rows);

  let baseW = count <= 2 ? 235 : count <= 4 ? 205 : count <= 8 ? 175 : 150;
  let baseH = baseW * 0.92;

  for (let i = 0; i < count; i++) {
    let item = list[i];
    if (!item.imgData) continue;

    if (!pinnedImageCache[item.imgData]) {
      pinnedImageCache[item.imgData] = loadImage(item.imgData);
    }
    let img = pinnedImageCache[item.imgData];

    let r = floor(i / cols);
    let c = i % cols;
    let itemsInThisRow = r === rows - 1 ? count - r * cols : cols;

    let stepX = min(baseW * 1.45, areaW / max(1, itemsInThisRow));
    let startX = width / 2 - ((itemsInThisRow - 1) * stepX) / 2;
    let px = startX + c * stepX;

    let py =
      rows === 1
        ? areaTop + areaH * 0.48
        : areaTop + areaH * (r === 0 ? 0.27 : 0.74);

    let tilt = (i % 2 === 0 ? -1 : 1) * 0.055 + (item.rot || 0) * 0.35;
    let scaleUp = item.isBig ? 1.18 : 1.0;
    let cardW = baseW * scaleUp;
    let cardH = baseH * scaleUp;
    let imgW = cardW * 0.88;
    let imgH = cardH * 0.71;

    push();
    translate(px, py);
    rotate(tilt);

    rectMode(CENTER);
    noStroke();
    fill(0, 0, 0, 75);
    rect(6, 8, cardW, cardH, 6);

    fill(248, 246, 240);
    stroke(item.isBig ? color(255, 80, 90) : color(200, 195, 180));
    strokeWeight(item.isBig ? 3.5 : 2);
    rect(0, 0, cardW, cardH, 5);

    if (img && img.width > 0) {
      imageMode(CENTER);
      image(img, 0, -cardH * 0.08, imgW, imgH);
    }

    noStroke();
    fill(0, 0, 0, 60);
    circle(2, -cardH / 2 + 12, 13);
    fill(item.isBig ? "#ff4b55" : "#d94b4b");
    circle(0, -cardH / 2 + 10, 13);
    fill(255, 180, 180);
    circle(-2, -cardH / 2 + 8, 4);

    fill(item.isBig ? color(190, 35, 45) : 30);
    textSize(count <= 4 ? 16 : 13);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    let label = item.isBig
      ? `${item.name || "조는 사람"} 📸미공유!`
      : `${item.name || "조는 사람"} 💤`;
    text(label, 0, cardH * 0.37);
    pop();
  }
}

function updateMissionState() {
  let elapsed = millis() - stateStartTime;

  if (
    missionState === "waiting" &&
    !warnPlayed &&
    WAIT_TIME - elapsed <= 2500
  ) {
    warnPlayed = true;
    playSound("warn");
  }

  if (missionState === "waiting" && elapsed >= WAIT_TIME) {
    startMission();
  } else if (missionState === "mission") {
    let limit = missionType === "share" ? SHARE_TIME : MISSION_TIME;
    if (elapsed >= limit) {
      if (missionType === "share" && shareArmed) {
        completeShareMission("📸 찰칵! 카메라 작업과정 공유 완료!");
      } else {
        missionState = "fail";
        failCount++;
        stateStartTime = millis();
        let bigPin = missionType === "share";
        shareArmed = false;
        isDraggingFile = false;
        resetStroke();
        playSound("fail");
        captureAndPin(bigPin);
      }
    }
  } else if (
    (missionState === "success" || missionState === "fail") &&
    elapsed >= RESULT_TIME
  ) {
    missionState = "waiting";
    isPersonalMission = false;
    missionType = "shape";
    shareArmed = false;
    absorbedImg = null;
    warnPlayed = false;
    stateStartTime = millis();
    feedbackMsg = "";
  }
}

function startMission() {
  missionCount++;
  missionState = "mission";
  isPersonalMission = false;
  stateStartTime = millis();
  shareArmed = false;
  absorbedImg = null;
  resetStroke();
  feedbackMsg = "";

  if (missionCount % 3 === 0) {
    missionType = "share";
  } else {
    missionType = "shape";
    targetShape = random(shapes);
  }

  playSound("mission");
  sendMissionNotification();
}

function checkPersonalMission() {
  if (!shared || !shared.personalMission || !me || !me.peerId) return;
  let pm = shared.personalMission;

  if (
    pm.id &&
    pm.id !== lastPersonalMissionId &&
    pm.targetPeerId === me.peerId
  ) {
    lastPersonalMissionId = pm.id;
    startPersonalMission(pm.targetShape);
  }
}

function startPersonalMission(shapeName) {
  missionState = "mission";
  missionType = "shape";
  isPersonalMission = true;
  shareArmed = false;
  stateStartTime = millis();
  targetShape = shapeName || random(shapes);
  resetStroke();
  feedbackMsg = "";

  playSound("mission");
  sendMissionNotification();
}

function drawTargetSelector() {
  targetSelectBtns = [];

  let otherGuests = [];
  if (guests && me) {
    otherGuests = guests.filter((g) => g.peerId && g.peerId !== me.peerId);
  }

  let rowCount = otherGuests.length > 0 ? min(otherGuests.length, 4) : 1;
  let modalW = 340;
  let modalH = 140 + rowCount * 50;
  let mx = width / 2;
  let my = height / 2;

  push();
  fill(0, 0, 0, 150);
  noStroke();
  rect(0, 0, width, height);

  rectMode(CENTER);
  fill(22, 38, 30);
  stroke(255, 230, 130);
  strokeWeight(2.5);
  rect(mx, my, modalW, modalH, 12);

  noStroke();
  fill(255, 240, 140);
  textSize(20);
  textStyle(BOLD);
  textAlign(CENTER, CENTER);
  text("🎯 누구에게 미션을 날릴까요?", mx, my - modalH / 2 + 34);

  let startY = my - modalH / 2 + 82;

  if (otherGuests.length > 0) {
    for (let i = 0; i < min(otherGuests.length, 4); i++) {
      let g = otherGuests[i];
      let friendName = g.name || `친구 ${i + 1}`;
      let by = startY + i * 50;
      let bw = 250;
      let bh = 38;

      fill(200, 55, 65);
      stroke(255);
      strokeWeight(1.5);
      rect(mx, by, bw, bh, 8);

      noStroke();
      fill(255);
      textSize(15);
      text(`⚡ ${friendName}에게 저격 미션 보내기`, mx, by + 1);

      targetSelectBtns.push({
        x: mx,
        y: by,
        w: bw,
        h: bh,
        action: "send",
        peerId: g.peerId,
        label: friendName,
      });
    }
  } else {
    let by = startY;
    let bw = 250;
    let bh = 38;

    fill(60, 120, 90);
    stroke(255);
    strokeWeight(1.5);
    rect(mx, by, bw, bh, 8);

    noStroke();
    fill(255);
    textSize(14);
    text("접속 친구 없음 (내 화면에 테스트하기)", mx, by + 1);

    targetSelectBtns.push({
      x: mx,
      y: by,
      w: bw,
      h: bh,
      action: "send",
      peerId: me ? me.peerId : "self",
      label: myName || "내 화면",
    });
  }

  let cancelY = my + modalH / 2 - 30;
  fill(60);
  stroke(200);
  strokeWeight(1);
  rect(mx, cancelY, 100, 30, 6);

  noStroke();
  fill(255);
  textSize(13);
  textStyle(NORMAL);
  text("취소", mx, cancelY + 1);

  targetSelectBtns.push({
    x: mx,
    y: cancelY,
    w: 100,
    h: 30,
    action: "cancel",
  });

  pop();
}

function resetStroke() {
  path = [];
  isPinching = false;
  pinchMissCount = 0;
  prevX = null;
  prevY = null;
  if (missionChalkLayer) missionChalkLayer.clear();
}

function captureAndPin(isBig = false) {
  if (video.width > 0 && video.height > 0 && shared) {
    let snapBuf = createGraphics(160, 120);
    snapBuf.image(video, 0, 0, 160, 120);
    let imgData = snapBuf.elt.toDataURL("image/jpeg", 0.45);
    snapBuf.remove();

    let nextPhotos = shared.pinnedPhotos ? [...shared.pinnedPhotos] : [];
    nextPhotos.push({
      imgData: imgData,
      name: myName || "조는 사람",
      spotIdx: nextPhotos.length % 8,
      rot: random(-0.32, 0.32),
      dx: random(-28, 28),
      dy: random(-26, 26),
      isBig: isBig,
    });

    if (nextPhotos.length > 20) {
      nextPhotos.shift();
    }
    shared.pinnedPhotos = nextPhotos;

    let who = myName || "조는 사람";
    let nextCounts = shared.pinCounts ? { ...shared.pinCounts } : {};
    nextCounts[who] = (nextCounts[who] || 0) + 1;
    shared.pinCounts = nextCounts;
  }
}

function drawChalkboardFrame() {
  noFill();
  stroke(88, 56, 34);
  strokeWeight(18);
  rect(9, 9, width - 18, height - 18);
}

function drawCenterArea() {
  if (mode === "chalkboard" && video.width > 0 && video.height > 0) {
    image(video, cx + 10, cy + 10, 10, 10);
  }

  fill(24, 42, 33);
  stroke(255, 255, 255, 120);
  strokeWeight(2);
  rect(cx, cy, cw, ch, 8);

  let scaleRatio = 1;
  let drawW = cw;
  let drawH = ch;
  let offsetX = cx;
  let offsetY = cy;

  if (video.width > 0 && video.height > 0) {
    scaleRatio = max(cw / video.width, ch / video.height);
    drawW = video.width * scaleRatio;
    drawH = video.height * scaleRatio;
    offsetX = cx + (cw - drawW) / 2;
    offsetY = cy + (ch - drawH) / 2;
  }

  if (mode === "camera") {
    if (video.width > 0 && video.height > 0) {
      push();
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(cx, cy, cw, ch);
      drawingContext.clip();
      image(video, offsetX, offsetY, drawW, drawH);
      drawingContext.restore();
      pop();
    }
  } else {
    image(chalkLayer, cx, cy);
  }

  if (isDraggingFile) {
    push();
    fill(47, 107, 71, 180);
    stroke(255, 235, 140);
    strokeWeight(4);
    drawingContext.setLineDash([10, 8]);
    rect(cx + 8, cy + 8, cw - 16, ch - 16, 8);
    drawingContext.setLineDash([]);

    noStroke();
    fill(255, 240, 140);
    textAlign(CENTER, CENTER);
    textSize(24);
    textStyle(BOLD);
    text("📥 여기에 놓으면 작업 캡쳐를 흡수합니다!", cx + cw / 2, cy + ch / 2);
    pop();
  }

  if (missionState === "mission" && missionType === "shape") {
    drawShapeGuide(targetShape);
    image(missionChalkLayer, cx, cy);
  }

  handleFingerChalk(offsetX, offsetY, scaleRatio);
  drawMissionBanner();
}

function handleFingerChalk(offsetX, offsetY, scaleRatio) {
  if (
    hands.length > 0 &&
    hands[0].keypoints &&
    hands[0].keypoints.length >= 21
  ) {
    let indexTip = hands[0].keypoints[8];
    let thumbTip = hands[0].keypoints[4];
    if (!indexTip || !thumbTip) return;

    let x = offsetX + (video.width - indexTip.x) * scaleRatio;
    let y = offsetY + indexTip.y * scaleRatio;

    let pinchDist = dist(indexTip.x, indexTip.y, thumbTip.x, thumbTip.y);
    let pinchingNow = pinchDist < 38;

    if (
      !(missionState === "waiting" && isGunActive) &&
      x > cx &&
      x < cx + cw &&
      y > cy &&
      y < cy + ch
    ) {
      push();
      if (pinchingNow) {
        fill(255, 245, 160);
        noStroke();
        circle(x, y, 16);
      } else {
        noFill();
        stroke(0, 255, 255);
        strokeWeight(2.5);
        circle(x, y, 18);
      }
      pop();
    }

    if (pinchingNow) {
      pinchMissCount = 0;
      if (!isPinching) {
        isPinching = true;
        path = [];
        prevX = x;
        prevY = y;
        if (missionState === "mission" && missionType === "shape") {
          missionChalkLayer.clear();
        }
      }

      if (prevX !== null && prevY !== null) {
        if (missionState === "mission" && missionType === "shape") {
          drawChalk(missionChalkLayer, prevX - cx, prevY - cy, x - cx, y - cy);
          path.push({ x: x, y: y });
        } else if (mode === "chalkboard") {
          drawChalk(chalkLayer, prevX - cx, prevY - cy, x - cx, y - cy);
        }
      }
      prevX = x;
      prevY = y;
    } else if (isPinching) {
      pinchMissCount++;
      if (pinchMissCount > 4) {
        finishFingerStroke();
      }
    }
  } else if (isPinching) {
    pinchMissCount++;
    if (pinchMissCount > 4) {
      finishFingerStroke();
    }
  }
}

function finishFingerStroke() {
  isPinching = false;
  pinchMissCount = 0;
  prevX = null;
  prevY = null;

  if (
    missionState === "mission" &&
    missionType === "shape" &&
    path.length >= 10
  ) {
    let recognized = recognizeShape(path);
    if (recognized === targetShape) {
      missionState = "success";
      isPersonalMission = false;
      successCount++;
      stateStartTime = millis();
      playSound("success");
      resetStroke();
    } else {
      feedbackMsg = `다시 그려보세요! (현재 인식: ${recognized})`;
      path = [];
      missionChalkLayer.clear();
    }
  }
}

function drawShapeGuide(shapeName) {
  push();
  translate(cx + cw / 2, cy + ch / 2 + 10);
  noFill();
  stroke(255, 255, 255, 105);
  strokeWeight(3);
  drawingContext.setLineDash([8, 8]);

  let r = min(cw, ch) * 0.22;
  if (shapeName === "동그라미") {
    circle(0, 0, r * 2);
  } else if (shapeName === "세모") {
    triangle(0, -r, -r * 0.95, r * 0.8, r * 0.95, r * 0.8);
  } else if (shapeName === "별") {
    beginShape();
    for (let i = 0; i < 10; i++) {
      let ang = -HALF_PI + (TWO_PI * i) / 10;
      let rad = i % 2 === 0 ? r : r * 0.45;
      vertex(cos(ang) * rad, sin(ang) * rad);
    }
    endShape(CLOSE);
  }
  drawingContext.setLineDash([]);
  pop();
}

function drawMissionBanner() {
  let elapsed = millis() - stateStartTime;
  shareBtnRect = null;

  noStroke();
  textAlign(CENTER, CENTER);

  if (missionState === "waiting") {
    let leftSec = ceil((WAIT_TIME - elapsed) / 1000);
    fill(0, 0, 0, 150);
    rect(cx + 12, cy + 12, cw - 24, 38, 6);
    fill(255);
    textSize(14.5);
    text(
      `다음 돌발 이벤트까지 ${leftSec}초  |  👉 손으로 총 모양을 만들어 친구를 조준해 보세요!`,
      cx + cw / 2,
      cy + 31,
    );
  } else if (missionState === "mission") {
    if (missionType === "share") {
      let leftSec = ceil((SHARE_TIME - elapsed) / 1000);
      fill(32, 95, 130, 230);
      rect(cx + 12, cy + 12, cw - 24, 62, 6);

      fill(255, 240, 140);
      textSize(19);
      textStyle(BOLD);
      text(
        `📸 돌발 작업과정 공유! (${leftSec}초 안에 인증, 미공유 시 대형 박제!)`,
        cx + cw / 2,
        cy + 30,
      );

      fill(255);
      textSize(13);
      textStyle(NORMAL);
      text(
        "컴퓨터 작업자는 캡쳐 파일을 여기로 드래그!  |  손작업은 아래 버튼 클릭 후 카메라에 보여주세요",
        cx + cw / 2,
        cy + 55,
      );

      let bw = 270;
      let bh = 40;
      let bx = cx + cw / 2 - bw / 2;
      let by = cy + ch - 58;
      shareBtnRect = { x: bx, y: by, w: bw, h: bh };

      push();
      fill(shareArmed ? color(47, 130, 80, 240) : color(20, 45, 65, 225));
      stroke(shareArmed ? color(168, 230, 207) : color(255, 235, 140));
      strokeWeight(2);
      rect(bx, by, bw, bh, 8);

      noStroke();
      fill(255);
      textSize(14);
      textStyle(BOLD);
      text(
        shareArmed
          ? `✅ 촬영 대기 중! (${leftSec}초 후 자동 찰칵!)`
          : "📷 카메라로 공유하기 (카운트다운 후 찰칵)",
        cx + cw / 2,
        by + bh / 2,
      );
      pop();
    } else {
      let leftSec = ceil((MISSION_TIME - elapsed) / 1000);
      if (isPersonalMission) {
        fill(165, 35, 110, 230);
      } else {
        fill(200, 40, 50, 220);
      }
      rect(cx + 12, cy + 12, cw - 24, 56, 6);

      fill(255, 240, 140);
      textSize(20);
      textStyle(BOLD);
      let prefix = isPersonalMission ? "🎯 개인 저격 미션!" : "⚡ 돌발 미션!";
      text(
        `${prefix} [${targetShape}] 그리기 (${leftSec}초)`,
        cx + cw / 2,
        cy + 30,
      );

      fill(255);
      textSize(13);
      textStyle(NORMAL);
      let sub =
        feedbackMsg !== ""
          ? feedbackMsg
          : "엄지·검지 핀치 또는 마우스 드래그로 그려보세요!";
      text(sub, cx + cw / 2, cy + 53);
    }
  } else if (missionState === "success") {
    if (absorbedImg) {
      push();
      imageMode(CENTER);
      fill(255);
      stroke(255, 235, 140);
      strokeWeight(3);
      rectMode(CENTER);
      rect(cx + cw / 2, cy + ch / 2 + 24, 212, 158, 8);
      image(absorbedImg, cx + cw / 2, cy + ch / 2 + 24, 200, 146);
      pop();
    }
    fill(30, 150, 80, 230);
    rect(cx + cw / 2 - 210, cy + 20, 420, 58, 12);
    fill(255);
    textSize(20);
    textStyle(BOLD);
    text(feedbackMsg || "🎉 미션 성공!", cx + cw / 2, cy + 49);
    textStyle(NORMAL);
  } else if (missionState === "fail") {
    fill(180, 30, 40, 230);
    rect(cx + cw / 2 - 230, cy + ch / 2 - 40, 460, 80, 12);
    fill(255);
    textSize(22);
    textStyle(BOLD);
    text(
      missionType === "share"
        ? "📸 작업과정 미공유! 대형 박제됨"
        : "📸 시간 초과! 칠판에 박제됨",
      cx + cw / 2,
      cy + ch / 2,
    );
    textStyle(NORMAL);
  }
}

// --- 야작 중: 왼쪽·오른쪽·아래 여백 곳곳에 다양한 각도로 붙는 박제 사진 ---
function drawPinnedPhotos() {
  let list = shared && shared.pinnedPhotos ? shared.pinnedPhotos : [];

  let leftX = (18 + cx) / 2;
  let rightX = (cx + cw + width - 18) / 2;
  let botY = (cy + ch + height - 18) / 2;

  let spots = [
    { x: rightX, y: height * 0.34 },
    { x: leftX, y: height * 0.34 },
    { x: rightX, y: height * 0.64 },
    { x: leftX, y: height * 0.64 },
    { x: rightX - 24, y: height * 0.49 },
    { x: leftX + 24, y: height * 0.49 },
    { x: cx + cw * 0.28, y: botY },
    { x: cx + cw * 0.72, y: botY },
  ];

  for (let i = 0; i < list.length; i++) {
    let item = list[i];
    if (!item.imgData) continue;

    if (!pinnedImageCache[item.imgData]) {
      pinnedImageCache[item.imgData] = loadImage(item.imgData);
    }
    let img = pinnedImageCache[item.imgData];
    let spot =
      spots[(item.spotIdx !== undefined ? item.spotIdx : i) % spots.length];
    let scaleUp = item.isBig ? 1.45 : 1.0;

    let offsetX = item.dx || 0;
    let offsetY = item.dy || 0;

    push();
    translate(spot.x + offsetX, spot.y + offsetY);
    rotate(item.rot || 0);

    rectMode(CENTER);
    noStroke();
    fill(0, 0, 0, 55);
    rect(3, 4, 136 * scaleUp, 126 * scaleUp, 4);

    fill(245);
    stroke(item.isBig ? color(255, 80, 90) : color(0, 0, 0, 80));
    strokeWeight(item.isBig ? 3 : 2);
    rect(0, 0, 136 * scaleUp, 126 * scaleUp, 4);

    if (img && img.width > 0) {
      imageMode(CENTER);
      image(img, 0, -10 * scaleUp, 120 * scaleUp, 90 * scaleUp);
    }

    noStroke();
    fill(item.isBig ? color(190, 35, 45) : 30);
    textSize(item.isBig ? 14 : 13);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    let label = item.isBig
      ? `${item.name || "조는 사람"} 📸미공유!`
      : `${item.name || "조는 사람"} 💤`;
    text(label, 0, 48 * scaleUp);
    pop();
  }
}

function drawChalk(pg, x1, y1, x2, y2) {
  let d = dist(x1, y1, x2, y2);
  let steps = max(1, floor(d / 2));
  for (let i = 0; i <= steps; i++) {
    let lx = lerp(x1, x2, i / steps);
    let ly = lerp(y1, y2, i / steps);
    for (let j = 0; j < 14; j++) {
      let rx = lx + random(-5, 5);
      let ry = ly + random(-5, 5);
      pg.noStroke();
      pg.fill(255, 255, 255, random(25, 95));
      pg.circle(rx, ry, random(1.5, 4));
    }
  }
}

function drawFriendCorners(isLobby) {
  friendBoxes = [];

  let fw = width * 0.17;
  let fh = height * 0.2;
  let pad = 28;

  let positions = [
    { x: pad, y: pad },
    { x: width - fw - pad, y: pad },
    { x: pad, y: height - fh - pad },
    { x: width - fw - pad, y: height - fh - pad },
  ];

  let otherGuests = [];
  if (guests && me) {
    otherGuests = guests.filter((g) => g.peerId && g.peerId !== me.peerId);
  }

  for (let i = 0; i < 4; i++) {
    let pos = positions[i];
    let guest = otherGuests[i];
    let vid = guest ? remoteVideos[guest.peerId] : null;
    let displayName = guest && guest.name ? guest.name : `빈 자리 ${i + 1}`;
    let isAimed = aimTargetIdx === i;

    friendBoxes.push({
      x: pos.x,
      y: pos.y,
      w: fw,
      h: fh,
      guest: guest,
      displayName: displayName,
    });

    fill(20, 35, 28);
    if (isAimed) {
      stroke(255, 75, 85);
      strokeWeight(4);
    } else {
      stroke(255, 255, 255, 90);
      strokeWeight(1.5);
    }
    rect(pos.x, pos.y, fw, fh, 8);

    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
      push();
      drawingContext.save();
      drawingContext.beginPath();
      drawingContext.rect(pos.x, pos.y, fw, fh);
      drawingContext.clip();

      let s = max(fw / vid.videoWidth, fh / vid.videoHeight);
      let dw = vid.videoWidth * s;
      let dh = vid.videoHeight * s;
      let ox = pos.x + (fw - dw) / 2;
      let oy = pos.y + (fh - dh) / 2;

      drawingContext.translate(ox + dw, oy);
      drawingContext.scale(-1, 1);
      drawingContext.drawImage(vid, 0, 0, dw, dh);
      drawingContext.restore();
      pop();

      noStroke();
      fill(0, 0, 0, 150);
      rect(pos.x, pos.y + fh - 26, fw, 26, 0, 0, 8, 8);
      fill(255);
      textSize(13);
      textAlign(CENTER, CENTER);
      text(displayName, pos.x + fw / 2, pos.y + fh - 13);
    } else {
      noStroke();
      fill(255, 255, 255, 180);
      textSize(15);
      textAlign(CENTER, CENTER);
      let labelText = guest
        ? `${displayName} (연결 중)`
        : isLobby
          ? `빈 자리 ${i + 1} (대기 중)`
          : `빈 자리 ${i + 1}`;
      text(labelText, pos.x + fw / 2, pos.y + fh / 2);
    }
  }
}

// --- 회전 좌표계(로컬 좌표) 기준 화면 좌표 변환 헬퍼 ---
function localToScreen(mx, my, angle, lx, ly) {
  return {
    x: mx + cos(angle) * lx - sin(angle) * ly,
    y: my + sin(angle) * lx + cos(angle) * ly,
  };
}

function drawMovingMessage() {
  let fw = width * 0.17;
  let fh = height * 0.2;
  let pad = 28;

  let cx1 = pad + fw / 2;
  let cy1 = pad + fh / 2;
  let cx2 = width - pad - fw / 2;
  let cy2 = height - pad - fh / 2;

  let topLen = cx2 - cx1;
  let sideLen = cy2 - cy1;
  let totalLen = topLen * 2 + sideLen * 2;

  if (!isEditingMsg) {
    msgDist = (msgDist + 2.2) % totalLen;
  }
  tailBtns = [];
  editMsgBtns = [];

  textSize(22);
  textStyle(BOLD);
  let textW = textWidth(customMsg);
  let editBtnW = 42;
  let missionBtnW = 74;
  let btnH = 30;
  let boxW = textW + editBtnW + missionBtnW + 64;
  let boxH = 46;

  let edges = [
    { start: 0, len: topLen, type: "top" },
    { start: topLen, len: sideLen, type: "right" },
    { start: topLen + sideLen, len: topLen, type: "bottom" },
    { start: topLen * 2 + sideLen, len: sideLen, type: "left" },
  ];

  for (let e of edges) {
    let candidates = [
      msgDist - e.start,
      msgDist - e.start + totalLen,
      msgDist - e.start - totalLen,
    ];

    for (let localD of candidates) {
      if (localD < -boxW / 2 || localD > e.len + boxW / 2) continue;

      push();
      drawingContext.save();
      drawingContext.beginPath();

      if (e.type === "top" || e.type === "bottom") {
        let yPos = e.type === "top" ? cy1 : cy2;
        drawingContext.rect(cx1, yPos - 40, topLen, 80);
      } else {
        let xPos = e.type === "right" ? cx2 : cx1;
        drawingContext.rect(xPos - 40, cy1, 80, sideLen);
      }
      drawingContext.clip();

      let mx, my, angle;
      if (e.type === "top") {
        mx = cx1 + localD;
        my = cy1;
        angle = 0;
      } else if (e.type === "right") {
        mx = cx2;
        my = cy1 + localD;
        angle = HALF_PI;
      } else if (e.type === "bottom") {
        mx = cx2 - localD;
        my = cy2;
        angle = 0;
      } else {
        mx = cx1;
        my = cy2 - localD;
        angle = -HALF_PI;
      }

      let tailSign = e.type === "bottom" ? 1 : -1;
      let missionBtnOffsetX = tailSign * (boxW / 2 - missionBtnW / 2 - 12);
      let editBtnOffsetX =
        missionBtnOffsetX - tailSign * (missionBtnW / 2 + editBtnW / 2 + 8);
      let textOffsetX =
        editBtnOffsetX - tailSign * (editBtnW / 2 + textW / 2 + 10);

      let missionPt = localToScreen(mx, my, angle, missionBtnOffsetX, 0);
      let editPt = localToScreen(mx, my, angle, editBtnOffsetX, 0);
      let textPt = localToScreen(mx, my, angle, textOffsetX, 0);

      let isInsideEdge = (pt) =>
        e.type === "top" || e.type === "bottom"
          ? pt.x > cx1 && pt.x < cx2
          : pt.y > cy1 && pt.y < cy2;

      if (isInsideEdge(missionPt)) {
        tailBtns.push({
          x: missionPt.x,
          y: missionPt.y,
          r: 26,
        });
      }

      if (isInsideEdge(editPt)) {
        editMsgBtns.push({
          x: editPt.x,
          y: editPt.y,
          r: 22,
        });
      }

      if (isInsideEdge(textPt)) {
        editMsgBtns.push({
          x: textPt.x,
          y: textPt.y,
          r: max(36, textW * 0.45),
        });
      }

      translate(mx, my);
      rotate(angle);

      rectMode(CENTER);
      fill(15, 25, 20, 235);
      stroke(isEditingMsg ? color(130, 245, 175) : color(255, 230, 130));
      strokeWeight(2);
      rect(0, 0, boxW, boxH, 10);

      noStroke();
      fill(255, 235, 140);
      textAlign(CENTER, CENTER);
      textSize(22);
      textStyle(BOLD);
      text(customMsg, textOffsetX, 1);

      fill(45, 95, 70);
      stroke(255, 235, 140);
      strokeWeight(1.2);
      rect(editBtnOffsetX, 0, editBtnW, btnH, 6);

      noStroke();
      fill(255);
      textSize(14);
      text("✏️", editBtnOffsetX, 1);

      fill(215, 55, 60);
      stroke(255);
      strokeWeight(1.5);
      rect(missionBtnOffsetX, 0, missionBtnW, btnH, 6);

      noStroke();
      fill(255);
      textSize(13);
      text("⚡ 미션", missionBtnOffsetX, 1);

      drawingContext.restore();
      pop();
    }
  }
  textStyle(NORMAL);
}

function recognizeShape(pts) {
  if (pts.length < 8) return "너무 짧음";

  let minX = pts[0].x,
    maxX = pts[0].x;
  let minY = pts[0].y,
    maxY = pts[0].y;
  for (let p of pts) {
    minX = min(minX, p.x);
    maxX = max(maxX, p.x);
    minY = min(minY, p.y);
    maxY = max(maxY, p.y);
  }
  let size = max(maxX - minX, maxY - minY);
  if (size < 40) return "너무 작음";

  let closeDist = dist(
    pts[0].x,
    pts[0].y,
    pts[pts.length - 1].x,
    pts[pts.length - 1].y,
  );
  let isClosed = closeDist < size * 0.55;

  let centerX = (minX + maxX) / 2;
  let centerY = (minY + maxY) / 2;
  let dists = pts.map((p) => dist(p.x, p.y, centerX, centerY));
  let avgDist = dists.reduce((a, b) => a + b, 0) / dists.length;
  let variance =
    dists.reduce((a, b) => a + (b - avgDist) ** 2, 0) / dists.length;
  let stdRatio = sqrt(variance) / (avgDist || 1);

  let sampleN = 20;
  let sampled = [];
  for (let i = 0; i < sampleN; i++) {
    let idx = floor(map(i, 0, sampleN - 1, 0, pts.length - 1));
    sampled.push(pts[idx]);
  }
  let corners = 0;
  for (let i = 1; i < sampled.length - 1; i++) {
    let v1 = createVector(
      sampled[i].x - sampled[i - 1].x,
      sampled[i].y - sampled[i - 1].y,
    );
    let v2 = createVector(
      sampled[i + 1].x - sampled[i].x,
      sampled[i + 1].y - sampled[i].y,
    );
    if (v1.mag() > 3 && v2.mag() > 3) {
      if (abs(v1.angleBetween(v2)) > radians(42)) {
        corners++;
      }
    }
  }

  if (isClosed && stdRatio < 0.28 && corners <= 2) return "동그라미";
  if (corners >= 4) return "별";
  if (corners >= 2) return "세모";
  return "알 수 없음";
}

function mousePressed() {
  unlockAudio();

  if (needsName) {
    for (let b of playerCardBtns) {
      if (
        mouseX > b.x - b.w / 2 &&
        mouseX < b.x + b.w / 2 &&
        mouseY > b.y - b.h / 2 &&
        mouseY < b.y + b.h / 2
      ) {
        selectPlayer(b.name);
        return;
      }
    }
    return;
  }

  if (sessionState !== "active") return;

  if (selectingTarget) {
    for (let b of targetSelectBtns) {
      if (
        mouseX > b.x - b.w / 2 &&
        mouseX < b.x + b.w / 2 &&
        mouseY > b.y - b.h / 2 &&
        mouseY < b.y + b.h / 2
      ) {
        if (b.action === "cancel") {
          selectingTarget = false;
        } else if (b.action === "send") {
          let chosenShape = random(shapes);
          if (shared) {
            shared.personalMission = {
              id: Date.now(),
              targetPeerId: b.peerId,
              targetShape: chosenShape,
            };
          }
          selectingTarget = false;
          tempNotice = `🎯 ${b.label}에게 [${chosenShape}] 저격 미션 발송!`;
          tempNoticeTimer = millis();
        }
        return;
      }
    }
    return;
  }

  if (
    missionState === "mission" &&
    missionType === "share" &&
    shareBtnRect &&
    mouseX >= shareBtnRect.x &&
    mouseX <= shareBtnRect.x + shareBtnRect.w &&
    mouseY >= shareBtnRect.y &&
    mouseY <= shareBtnRect.y + shareBtnRect.h
  ) {
    shareArmed = !shareArmed;
    return;
  }

  for (let b of tailBtns) {
    if (dist(mouseX, mouseY, b.x, b.y) <= b.r) {
      closeMsgEditor();
      selectingTarget = true;
      return;
    }
  }

  for (let b of editMsgBtns) {
    if (dist(mouseX, mouseY, b.x, b.y) <= b.r) {
      openMsgEditor();
      return;
    }
  }

  if (
    missionState === "mission" &&
    missionType === "shape" &&
    mouseX > cx &&
    mouseX < cx + cw &&
    mouseY > cy &&
    mouseY < cy + ch
  ) {
    path = [];
    missionChalkLayer.clear();
  }
}

function mouseDragged() {
  if (needsName || sessionState !== "active" || selectingTarget) return;

  if (mouseX > cx && mouseX < cx + cw && mouseY > cy && mouseY < cy + ch) {
    if (missionState === "mission" && missionType === "shape") {
      drawChalk(
        missionChalkLayer,
        pmouseX - cx,
        pmouseY - cy,
        mouseX - cx,
        mouseY - cy,
      );
      path.push({ x: mouseX, y: mouseY });
    } else if (mode === "chalkboard") {
      drawChalk(
        chalkLayer,
        pmouseX - cx,
        pmouseY - cy,
        mouseX - cx,
        mouseY - cy,
      );
    }
  }
}

function mouseReleased() {
  if (
    !needsName &&
    sessionState === "active" &&
    !selectingTarget &&
    missionState === "mission" &&
    missionType === "shape" &&
    path.length >= 10
  ) {
    finishFingerStroke();
  }
}

function drawTempNotice() {
  if (tempNotice !== "" && millis() - tempNoticeTimer < 2000) {
    push();
    rectMode(CENTER);
    fill(0, 0, 0, 200);
    stroke(255, 230, 130);
    strokeWeight(1.5);
    rect(width / 2, height - 36, 400, 36, 8);

    noStroke();
    fill(255, 235, 140);
    textSize(14);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text(tempNotice, width / 2, height - 36);
    pop();
  }
}
