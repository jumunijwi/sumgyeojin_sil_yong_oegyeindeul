// 야작 앱 - 전체 통합본 (p5.party + PeerJS + 공유 박제 + 핀치/마우스 그리기 + 사운드/알림)

let video;
let handPose;
let hands = [];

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
let friends = ["친구 1", "친구 2", "친구 3", "친구 4"];

// --- 움직이는 커스텀 메시지 & 꼬리 버튼 ---
let msgDist = 0;
let customMsg = "오늘 밤샘 파이팅!! 조는 사람 바로 박제함 👀";
let tailBtns = [];
let tempNotice = "";
let tempNoticeTimer = 0;

// --- 미션 & 박제 상태 변수 ---
let shapes = ["동그라미", "세모", "별"];
let targetShape = "";
let missionState = "waiting";
let stateStartTime = 0;
let WAIT_TIME = 6000;
let MISSION_TIME = 20000;
let RESULT_TIME = 2500;
let feedbackMsg = "";
let pinnedImageCache = {};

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
  partyConnect("wss://demoserver.p5party.org", "yajak_5room");
  shared = partyLoadShared("shared", {
    sessionState: "lobby",
    customMsg: "오늘 밤샘 파이팅!! 조는 사람 바로 박제함 👀",
    pinnedPhotos: [],
  });
  me = partyLoadMyShared({
    peerId: "",
    name: "동기",
  });
  guests = partyLoadGuestShareds();
}

function setup() {
  createCanvas(windowWidth, windowHeight);

  video = createCapture(VIDEO, { flipped: true });
  video.size(640, 480);
  video.hide();

  initPeer();
  startHandPoseWhenReady();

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
  styleButton(backBtn, "#254434", "12px 26px", "16px");

  updateLayout();
  updateButtonVisibility();

  // 백그라운드 미션 타이머 + 새 친구 접속 시 영상 연결 체크
  setInterval(() => {
    if (sessionState === "active") {
      updateMissionState();
    }
    connectToNewGuests();
  }, 1000);
}

async function startHandPoseWhenReady() {
  try {
    handPose = await ml5.handPose({ flipped: true, runtime: "tfjs" });
    if (handPose.ready) await handPose.ready;

    // 웹캠 첫 프레임이 실제로 들어올 때까지 대기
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
  peer = new Peer();

  peer.on("open", (id) => {
    me.peerId = id;
  });

  peer.on("call", (call) => {
    if (video && video.elt && video.elt.srcObject) {
      call.answer(video.elt.srcObject);
      call.on("stream", (remoteStream) => {
        addRemoteVideo(call.peer, remoteStream);
      });
    }
  });
}

function connectToNewGuests() {
  if (!peer || !me || !me.peerId || !guests) return;
  if (!video || !video.elt || !video.elt.srcObject) return;

  for (let g of guests) {
    if (
      g.peerId &&
      g.peerId !== me.peerId &&
      !remoteVideos[g.peerId] &&
      !calledPeers[g.peerId]
    ) {
      calledPeers[g.peerId] = true;
      let call = peer.call(g.peerId, video.elt.srcObject);
      if (call) {
        call.on("stream", (remoteStream) => {
          addRemoteVideo(g.peerId, remoteStream);
        });
      }
    }
  }
}

function addRemoteVideo(peerId, stream) {
  if (remoteVideos[peerId]) return;
  let vid = document.createElement("video");
  vid.srcObject = stream;
  vid.muted = true;
  vid.playsInline = true;
  vid.play().catch(() => {});
  remoteVideos[peerId] = vid;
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
    let noti = new Notification("⚡ 돌발 야작 미션!", {
      body: `[${targetShape}] 그리기가 시작됐어요! (${MISSION_TIME / 1000}초 안에 확인)`,
    });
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

  toggleBtn.position(cx, cy - 44);
  clearBtn.position(cx + 130, cy - 44);
  endBtn.position(cx + cw - 92, cy - 44);

  startBtn.position(cx + cw / 2 - 80, cy + ch / 2 + 40);
  backBtn.position(cx + cw / 2 - 78, cy + ch / 2 + 70);
}

function updateButtonVisibility() {
  if (sessionState === "lobby") {
    startBtn.show();
    toggleBtn.hide();
    clearBtn.hide();
    endBtn.hide();
    backBtn.hide();
  } else if (sessionState === "active") {
    startBtn.hide();
    toggleBtn.show();
    if (mode === "chalkboard") clearBtn.show();
    else clearBtn.hide();
    endBtn.show();
    backBtn.hide();
  } else if (sessionState === "ended") {
    startBtn.hide();
    toggleBtn.hide();
    clearBtn.hide();
    endBtn.hide();
    backBtn.show();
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
  }
  applyStartSession();
}

function applyStartSession() {
  sessionState = "active";
  sessionStartTime = millis();
  successCount = 0;
  failCount = 0;
  mode = "camera";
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
  }
  applyGoToLobby();
}

function applyGoToLobby() {
  sessionState = "lobby";
  resetStroke();
  updateButtonVisibility();
}

function syncSharedState() {
  if (!shared || !shared.sessionState) return;
  if (shared.sessionState !== sessionState) {
    if (shared.sessionState === "active") applyStartSession();
    else if (shared.sessionState === "ended") applyEndSession();
    else if (shared.sessionState === "lobby") applyGoToLobby();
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
  syncSharedState();

  background(30, 52, 40);
  drawChalkboardFrame();

  if (sessionState === "lobby") {
    drawFriendCorners(true);
    drawLobbyScreen();
  } else if (sessionState === "active") {
    drawMovingMessage();
    updateMissionState();
    drawCenterArea();
    drawFriendCorners(false);
    drawPinnedPhotos();
    drawTempNotice();
  } else if (sessionState === "ended") {
    drawFriendCorners(false);
    drawEndedScreen();
    drawPinnedPhotos();
  }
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
  text("🌙 야작 대기실", cx + cw / 2, cy + ch / 2 - 70);

  let connectedCount = guests ? guests.length : 1;
  fill(255, 255, 255, 210);
  textSize(16);
  textStyle(NORMAL);
  text(
    `현재 접속 인원: ${connectedCount}명 — 준비가 되면 야작을 시작하세요!`,
    cx + cw / 2,
    cy + ch / 2 - 15,
  );
}

function drawEndedScreen() {
  fill(24, 42, 33);
  stroke(255, 255, 255, 130);
  strokeWeight(2);
  rect(cx, cy, cw, ch, 10);

  noStroke();
  textAlign(CENTER, CENTER);

  fill(255, 240, 140);
  textSize(34);
  textStyle(BOLD);
  text("☀️ 오늘의 야작 끝!", cx + cw / 2, cy + ch / 2 - 90);

  fill(255);
  textSize(18);
  textStyle(NORMAL);
  text(`총 야작 시간 : ${sessionDurationStr}`, cx + cw / 2, cy + ch / 2 - 25);
  text(`미션 성공 : ${successCount}회`, cx + cw / 2, cy + ch / 2 + 8);
  text(`칠판 박제 : ${failCount}회`, cx + cw / 2, cy + ch / 2 + 40);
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
  } else if (missionState === "mission" && elapsed >= MISSION_TIME) {
    missionState = "fail";
    failCount++;
    stateStartTime = millis();
    resetStroke();
    playSound("fail");
    captureAndPin();
  } else if (
    (missionState === "success" || missionState === "fail") &&
    elapsed >= RESULT_TIME
  ) {
    missionState = "waiting";
    warnPlayed = false;
    stateStartTime = millis();
    feedbackMsg = "";
  }
}

function startMission() {
  missionState = "mission";
  stateStartTime = millis();
  targetShape = random(shapes);
  resetStroke();
  feedbackMsg = "";

  playSound("mission");
  sendMissionNotification();
}

function resetStroke() {
  path = [];
  isPinching = false;
  pinchMissCount = 0;
  prevX = null;
  prevY = null;
  if (missionChalkLayer) missionChalkLayer.clear();
}

function captureAndPin() {
  if (video.width > 0 && video.height > 0 && shared) {
    let snapBuf = createGraphics(160, 120);
    snapBuf.image(video, 0, 0, 160, 120);
    let imgData = snapBuf.elt.toDataURL("image/jpeg", 0.55);
    snapBuf.remove();

    if (!shared.pinnedPhotos) shared.pinnedPhotos = [];
    shared.pinnedPhotos.push({
      imgData: imgData,
      spotIdx: shared.pinnedPhotos.length % 4,
      rot: random(-0.12, 0.12),
    });

    if (shared.pinnedPhotos.length > 4) {
      shared.pinnedPhotos.shift();
    }
  }
}

function drawChalkboardFrame() {
  noFill();
  stroke(88, 56, 34);
  strokeWeight(18);
  rect(9, 9, width - 18, height - 18);
}

function drawCenterArea() {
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

  if (missionState === "mission") {
    drawShapeGuide(targetShape);
    image(missionChalkLayer, cx, cy);
  }

  handleFingerChalk(offsetX, offsetY, scaleRatio);
  drawMissionBanner();
}

function handleFingerChalk(offsetX, offsetY, scaleRatio) {
  if (hands.length > 0) {
    let indexTip = hands[0].index_finger_tip;
    let thumbTip = hands[0].thumb_tip;

    let x = offsetX + (video.width - indexTip.x) * scaleRatio;
    let y = offsetY + indexTip.y * scaleRatio;

    let pinchDist = dist(indexTip.x, indexTip.y, thumbTip.x, thumbTip.y);
    let pinchingNow = pinchDist < 38;

    if (x > cx && x < cx + cw && y > cy && y < cy + ch) {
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
        if (missionState === "mission") {
          missionChalkLayer.clear();
        }
      }

      if (prevX !== null && prevY !== null) {
        if (missionState === "mission") {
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

  if (missionState === "mission" && path.length >= 10) {
    let recognized = recognizeShape(path);
    if (recognized === targetShape) {
      missionState = "success";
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

  noStroke();
  textAlign(CENTER, CENTER);

  if (missionState === "waiting") {
    let leftSec = ceil((WAIT_TIME - elapsed) / 1000);
    fill(0, 0, 0, 150);
    rect(cx + 12, cy + 12, cw - 24, 38, 6);
    fill(255);
    textSize(15);
    text(`다음 모양 미션까지 ${leftSec}초`, cx + cw / 2, cy + 31);
  } else if (missionState === "mission") {
    let leftSec = ceil((MISSION_TIME - elapsed) / 1000);
    fill(200, 40, 50, 220);
    rect(cx + 12, cy + 12, cw - 24, 56, 6);

    fill(255, 240, 140);
    textSize(20);
    textStyle(BOLD);
    text(
      `⚡ 돌발 미션! [${targetShape}] 그리기 (${leftSec}초)`,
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
  } else if (missionState === "success") {
    fill(30, 150, 80, 230);
    rect(cx + cw / 2 - 170, cy + ch / 2 - 40, 340, 80, 12);
    fill(255);
    textSize(28);
    textStyle(BOLD);
    text("🎉 미션 성공!", cx + cw / 2, cy + ch / 2);
    textStyle(NORMAL);
  } else if (missionState === "fail") {
    fill(180, 30, 40, 230);
    rect(cx + cw / 2 - 210, cy + ch / 2 - 40, 420, 80, 12);
    fill(255);
    textSize(24);
    textStyle(BOLD);
    text("📸 시간 초과! 칠판에 박제됨", cx + cw / 2, cy + ch / 2);
    textStyle(NORMAL);
  }
}

function drawPinnedPhotos() {
  let list = shared && shared.pinnedPhotos ? shared.pinnedPhotos : [];

  let leftX = (18 + cx) / 2;
  let rightX = (cx + cw + width - 18) / 2;
  let spots = [
    { x: rightX, y: height * 0.38 },
    { x: leftX, y: height * 0.38 },
    { x: rightX, y: height * 0.62 },
    { x: leftX, y: height * 0.62 },
  ];

  for (let i = 0; i < list.length; i++) {
    let item = list[i];
    if (!item.imgData) continue;

    if (!pinnedImageCache[item.imgData]) {
      pinnedImageCache[item.imgData] = loadImage(item.imgData);
    }
    let img = pinnedImageCache[item.imgData];
    let spot = spots[(item.spotIdx || i) % 4];

    push();
    translate(spot.x, spot.y);
    rotate(item.rot || 0);

    rectMode(CENTER);
    fill(245);
    stroke(0, 0, 0, 80);
    strokeWeight(2);
    rect(0, 0, 136, 126, 4);

    if (img && img.width > 0) {
      imageMode(CENTER);
      image(img, 0, -10, 120, 90);
    }

    noStroke();
    fill(30);
    textSize(13);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text("조는 사람 💤", 0, 48);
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

    fill(20, 35, 28);
    stroke(255, 255, 255, 90);
    strokeWeight(1.5);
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
      text(friends[i], pos.x + fw / 2, pos.y + fh - 13);
    } else {
      noStroke();
      fill(255, 255, 255, 180);
      textSize(15);
      textAlign(CENTER, CENTER);
      let labelText = isLobby ? `${friends[i]} (대기 중)` : friends[i];
      text(labelText, pos.x + fw / 2, pos.y + fh / 2);
    }
  }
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

  msgDist = (msgDist + 2.2) % totalLen;
  tailBtns = [];

  textSize(22);
  textStyle(BOLD);
  let textW = textWidth(customMsg);
  let btnW = 74;
  let btnH = 30;
  let boxW = textW + btnW + 52;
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
      let textOffsetX = -tailSign * (btnW / 2 + 6);
      let btnOffsetX = tailSign * (boxW / 2 - btnW / 2 - 12);

      let screenBtnX = mx + cos(angle) * btnOffsetX;
      let screenBtnY = my + sin(angle) * btnOffsetX;
      let isVisible =
        e.type === "top" || e.type === "bottom"
          ? screenBtnX > cx1 && screenBtnX < cx2
          : screenBtnY > cy1 && screenBtnY < cy2;

      if (isVisible) {
        tailBtns.push({
          x: screenBtnX,
          y: screenBtnY,
          r: 26,
        });
      }

      translate(mx, my);
      rotate(angle);

      rectMode(CENTER);
      fill(15, 25, 20, 235);
      stroke(255, 230, 130);
      strokeWeight(2);
      rect(0, 0, boxW, boxH, 10);

      noStroke();
      fill(255, 235, 140);
      textAlign(CENTER, CENTER);
      textSize(22);
      textStyle(BOLD);
      text(customMsg, textOffsetX, 1);

      fill(215, 55, 60);
      stroke(255);
      strokeWeight(1.5);
      rect(btnOffsetX, 0, btnW, btnH, 6);

      noStroke();
      fill(255);
      textSize(13);
      text("⚡ 미션", btnOffsetX, 1);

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
  if (sessionState !== "active") return;

  for (let b of tailBtns) {
    if (dist(mouseX, mouseY, b.x, b.y) <= b.r) {
      tempNotice = "⚡ 친구에게 돌발 미션 발송! (임시 버튼 작동 확인)";
      tempNoticeTimer = millis();
      return;
    }
  }

  if (
    missionState === "mission" &&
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
  if (sessionState !== "active") return;

  if (mouseX > cx && mouseX < cx + cw && mouseY > cy && mouseY < cy + ch) {
    if (missionState === "mission") {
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
    sessionState === "active" &&
    missionState === "mission" &&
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
    rect(width / 2, height - 36, 380, 36, 8);

    noStroke();
    fill(255, 235, 140);
    textSize(14);
    textStyle(BOLD);
    textAlign(CENTER, CENTER);
    text(tempNotice, width / 2, height - 36);
    pop();
  }
}
