This plugin adds two icon buttons above the Paseo composer, a camera for photos and a video camera for videos. Press one to open the camera in that mode, take a photo or record a video, and either send it straight to the agent or drop the file into the message you are writing. Without it you take the picture on another device and move the file over yourself.

The camera runs in the browser where you are using Paseo. The browser asks for the camera the first time, and for the microphone the first time you use video. If there is no microphone the video is recorded without sound. When more than one camera is available you can choose it from a menu or flip between them. An optional three second timer is off by default.

Send saves the file and queues a message to the agent with its path, so a running turn is not interrupted. Attach writes the path into your current message, the same way a dragged file does, so you can add your own words around it. A video plays back in the panel before you decide.

Photos are PNG files. Videos are MP4 where the browser supports it and WebM otherwise, up to two minutes long. How much of a video the agent understands depends on its model and tools. The message suggests extracting frames and transcribing the audio when it cannot open video directly.

Files are written on the daemon host, in `File Temporanei Agenti AI/scatta-foto/scatti` inside the home directory of the user who runs the daemon, and stay there until you delete them. The plugin uploads nothing to any third party.

It needs Paseo 0.21.1 or later and no account or token. It works in Paseo on the web, on a computer or in a phone browser, and in the Paseo mobile apps. The Paseo desktop app does not grant camera access, so the panel tells you to open Paseo in the browser. The interface is in English and Italian.

In the mobile apps each button opens the phone's own camera, one for photos and one for videos. A preview then lets you retake, attach or send. Photos are JPEG files and videos are 720p MP4 on iPhone. A file over 200 MB is refused. The plugin uses the camera module that ships inside the Paseo app, and the buttons stay hidden in an app build without it.
