This plugin adds three icon buttons above the Paseo composer. The camera takes a photo, the video camera records a video, and the upload button picks a photo or video you already have. The file goes into the message you are writing, or straight to the agent from the camera panel in the browser. Without it you take the picture on another device and move the file over yourself.

The camera runs in the browser where you are using Paseo. The browser asks for the camera the first time, and for the microphone the first time you use video. If there is no microphone the video is recorded without sound. When more than one camera is available you can choose it from a menu or flip between them. An optional three second timer is off by default.

Send saves the file and queues a message to the agent with its path, so a running turn is not interrupted. Attach writes the path into your current message, the same way a dragged file does, so you can add your own words around it. A video plays back in the panel before you decide.

Photos are PNG files. Videos are MP4 where the browser supports it and WebM otherwise, up to two minutes long. How much of a video the agent understands depends on its model and tools. The message suggests extracting frames and transcribing the audio when it cannot open video directly.

Files are written on the daemon host, in `File Temporanei Agenti AI/scatta-foto/scatti` inside the home directory of the user who runs the daemon, and stay there until you delete them. The plugin uploads nothing to any third party.

It needs Paseo 0.21.1 or later and no account or token. It works in Paseo on the web, on a computer or in a phone browser, and in the Paseo mobile apps. The Paseo desktop app does not grant camera access, so the panel tells you to open Paseo in the browser. The interface is in English and Italian.

In the mobile apps the first two buttons open the phone's own camera and the third opens the photo library. Uploads, and everything you take in the mobile apps, start right away with no extra preview. The button you pressed shows the percentage, then a check mark, and the file path appears in your message. Photos are JPEG files and videos are 720p MP4 on iPhone. An uploaded file or a phone recording over 200 MB is refused. The plugin uses the camera module that ships inside the Paseo app, and the buttons stay hidden in an app build without it.
