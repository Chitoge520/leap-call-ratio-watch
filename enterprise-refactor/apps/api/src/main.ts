import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./modules/app.module.js";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { cors: true });
  app.setGlobalPrefix("api");
  const config = new DocumentBuilder()
    .setTitle("Leap Watch API")
    .setDescription("A-share market review, featured pool, AI-enhanced research workflows")
    .setVersion("0.1.0")
    .build();
  SwaggerModule.setup("docs", app, SwaggerModule.createDocument(app, config));
  const port = Number(process.env.PORT || 4174);
  await app.listen(port);
}

void bootstrap();
